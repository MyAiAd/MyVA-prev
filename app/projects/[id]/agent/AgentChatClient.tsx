'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Send,
  Loader2,
  Bot,
  User,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Phone,
  PhoneOff,
  AlertCircle,
} from 'lucide-react';
import { ProjectDetail } from '@/app/actions/getProjectDetail';
import { useVAD } from '@/components/voice/useVAD';
import { useTTS } from '@/components/voice/useTTS';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ChatMessage {
  id: string;
  role: 'user' | 'agent' | 'system';
  content: string;
  createdAt: string;
  toolsUsed?: string[];
  /** Model info for agent messages (US-025) */
  modelUsed?: {
    provider: string;
    model: string;
    tier: string;
  };
  /** Whether model was switched for this response (US-025) */
  modelSwitched?: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function AgentChatClient({
  project,
}: {
  project: ProjectDetail;
}) {
  const router = useRouter();

  // ---- Chat state ----
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(true);

  // ---- Voice state (US-086) ----
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);

  // ---- Continuous voice mode state (US-087) ----
  const [voiceModeActive, setVoiceModeActive] = useState(false);
  const [vadLevel, setVadLevel] = useState(0);

  // ---- Refs ----
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  // ---- TTS hook (US-086) ----
  const tts = useTTS({
    enabled: ttsEnabled || voiceModeActive,
    onComplete: () => {
      // In voice mode, re-activate mic after agent finishes speaking (US-087)
      if (voiceModeActive) {
        startVADListening();
      }
    },
    onError: (err) => {
      console.error('TTS error:', err);
      // Still re-activate mic in voice mode on TTS error
      if (voiceModeActive) {
        startVADListening();
      }
    },
  });

  // ---- VAD hook (US-087) ----
  const vad = useVAD({
    enabled: voiceModeActive,
    sensitivity: 0.6,
    onSpeechStart: () => {
      // Interrupt TTS if agent is speaking (US-087)
      if (tts.isSpeaking) {
        tts.stop();
      }
    },
    onSpeechEnd: (audio) => {
      handleVADSpeechEnd(audio);
    },
    onVadLevel: (level) => {
      setVadLevel(level);
    },
    endOfSpeechTimeoutMs: 1200,
    midSpeechPauseToleranceMs: 600,
  });

  const startVADListening = useCallback(() => {
    if (vad.isInitialized) {
      vad.startVAD();
    }
  }, [vad]);

  // ---- Load message history on mount (US-085) ----
  useEffect(() => {
    async function loadHistory() {
      try {
        const response = await fetch(
          `/api/agent/history?projectId=${project.id}`
        );
        if (response.ok) {
          const data = await response.json();
          if (data.messages && data.messages.length > 0) {
            setMessages(
              data.messages.map(
                (m: {
                  id: string;
                  role: string;
                  content: string;
                  created_at: string;
                }) => ({
                  id: m.id,
                  role: m.role as 'user' | 'agent' | 'system',
                  content: m.content,
                  createdAt: m.created_at,
                })
              )
            );
          }
        }
      } catch (err) {
        console.error('Failed to load chat history:', err);
      } finally {
        setLoadingHistory(false);
      }
    }

    loadHistory();
  }, [project.id]);

  // ---- Auto-scroll to bottom ----
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ---- Cleanup voice mode on unmount / navigate away (US-087) ----
  useEffect(() => {
    return () => {
      if (voiceModeActive) {
        setVoiceModeActive(false);
      }
      tts.stop();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
    // Only run on unmount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- Send message (US-085) ----
  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || isSending) return;

      setError(null);
      setIsSending(true);
      setInput('');

      // Optimistic user message
      const userMsg: ChatMessage = {
        id: `temp-${Date.now()}`,
        role: 'user',
        content: trimmed,
        createdAt: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, userMsg]);

      try {
        const response = await fetch('/api/agent/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: project.id,
            message: trimmed,
          }),
        });

        if (!response.ok) {
          const errData = await response.json().catch(() => ({}));
          throw new Error(
            errData.error || `Request failed (${response.status})`
          );
        }

        const data = await response.json();

        const agentMsg: ChatMessage = {
          id: `agent-${Date.now()}`,
          role: 'agent',
          content: data.content,
          createdAt: data.timestamp || new Date().toISOString(),
          toolsUsed: data.toolsUsed,
          // US-025: Capture model metadata
          modelUsed: data.modelUsed,
          modelSwitched: data.modelSwitched,
        };
        setMessages((prev) => [...prev, agentMsg]);

        // TTS readback (US-086) — speaks if ttsEnabled or voiceModeActive
        if (ttsEnabled || voiceModeActive) {
          tts.speak(data.content);
        } else if (voiceModeActive) {
          // In voice mode without TTS, still re-activate mic
          startVADListening();
        }
      } catch (err) {
        const errMsg =
          err instanceof Error ? err.message : 'Failed to send message';
        setError(errMsg);
      } finally {
        setIsSending(false);
      }
    },
    [
      isSending,
      project.id,
      ttsEnabled,
      voiceModeActive,
      tts,
      startVADListening,
    ]
  );

  // ---- Handle form submit ----
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  // ---- Handle key press (Enter to send, Shift+Enter for newline) ----
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  // ---- Manual mic recording (US-086) ----
  const startRecording = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : 'audio/mp4';

      const recorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;

        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        audioChunksRef.current = [];

        if (audioBlob.size > 0) {
          await transcribeAndSend(audioBlob);
        }
      };

      recorder.start();
      setIsRecording(true);
    } catch (err) {
      console.error('Mic error:', err);
      setError('Failed to access microphone');
    }
  }, []);

  const stopRecording = useCallback(() => {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state === 'recording'
    ) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  }, []);

  // ---- Transcribe audio blob and send as message ----
  const transcribeAndSend = useCallback(
    async (audioBlob: Blob) => {
      setIsTranscribing(true);
      try {
        const response = await fetch('/api/transcribe', {
          method: 'POST',
          body: audioBlob,
          headers: { 'Content-Type': audioBlob.type },
        });

        if (!response.ok) {
          throw new Error(`Transcription failed: ${response.status}`);
        }

        const result = await response.json();

        if (result.hallucination_filtered) {
          setError('Audio was too short or unclear. Please try again.');
          // Re-activate mic in voice mode
          if (voiceModeActive) {
            startVADListening();
          }
          return;
        }

        const transcript = result.transcript?.trim();
        if (transcript) {
          await sendMessage(transcript);
        } else {
          setError('No speech detected. Please try again.');
          if (voiceModeActive) {
            startVADListening();
          }
        }
      } catch (err) {
        console.error('Transcription error:', err);
        setError('Failed to transcribe audio');
        if (voiceModeActive) {
          startVADListening();
        }
      } finally {
        setIsTranscribing(false);
      }
    },
    [sendMessage, voiceModeActive, startVADListening]
  );

  // ---- Handle VAD speech end (US-087) ----
  const handleVADSpeechEnd = useCallback(
    (audio: Float32Array) => {
      // Convert Float32Array to WAV Blob for Whisper
      const wavBlob = float32ToWav(audio, 16000);
      transcribeAndSend(wavBlob);
    },
    [transcribeAndSend]
  );

  // ---- Toggle voice mode (US-087) ----
  const toggleVoiceMode = useCallback(() => {
    if (voiceModeActive) {
      // Deactivate
      setVoiceModeActive(false);
      tts.stop();
      setVadLevel(0);
    } else {
      // Activate
      setVoiceModeActive(true);
      setTtsEnabled(true);
    }
  }, [voiceModeActive, tts]);

  // ---- Tap-to-interrupt in voice mode (US-087) ----
  const handleVoiceModeInterrupt = useCallback(() => {
    if (voiceModeActive && tts.isSpeaking) {
      tts.stop();
      startVADListening();
    }
  }, [voiceModeActive, tts, startVADListening]);

  // ---- Start VAD when voice mode activates (US-087) ----
  useEffect(() => {
    if (voiceModeActive && vad.isInitialized && !isSending && !isTranscribing) {
      startVADListening();
    }
  }, [
    voiceModeActive,
    vad.isInitialized,
    isSending,
    isTranscribing,
    startVADListening,
  ]);

  // ---- Render ----
  return (
    <div className="flex flex-col h-[calc(100vh-4rem)] max-w-4xl mx-auto">
      {/* Header */}
      <header className="flex items-center gap-4 px-4 py-3 border-b shrink-0">
        <Link
          href={`/projects/${project.id}`}
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
          aria-label="Back to project"
        >
          <ArrowLeft className="w-4 h-4" />
        </Link>

        <div className="flex-1 min-w-0">
          <h1 className="text-lg font-semibold truncate flex items-center gap-2">
            <Bot className="w-5 h-5 text-primary shrink-0" />
            Agent Chat
          </h1>
          <p className="text-xs text-muted-foreground truncate">
            {project.name}
          </p>
        </div>

        {/* Voice Mode Toggle (US-087) */}
        <button
          onClick={toggleVoiceMode}
          className={`
            inline-flex items-center gap-2 px-3 py-1.5 text-sm rounded-full
            transition-all duration-200 font-medium
            ${
              voiceModeActive
                ? 'bg-green-500 text-white hover:bg-green-600 shadow-md'
                : 'bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700'
            }
          `}
          aria-label={
            voiceModeActive
              ? 'Deactivate voice mode'
              : 'Activate voice mode'
          }
          title={
            voiceModeActive
              ? 'Voice mode active — tap to deactivate'
              : 'Enable continuous voice conversation'
          }
        >
          {voiceModeActive ? (
            <PhoneOff className="w-4 h-4" />
          ) : (
            <Phone className="w-4 h-4" />
          )}
          <span className="hidden sm:inline">
            {voiceModeActive ? 'End Voice' : 'Voice Mode'}
          </span>
        </button>

        {/* TTS Toggle (US-086) */}
        <button
          onClick={() => {
            if (tts.isSpeaking) tts.stop();
            setTtsEnabled(!ttsEnabled);
          }}
          className={`
            p-2 rounded-full transition-all duration-200
            ${
              ttsEnabled
                ? 'bg-blue-100 text-blue-700 dark:bg-blue-900 dark:text-blue-300'
                : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-300'
            }
          `}
          aria-label={ttsEnabled ? 'Disable TTS readback' : 'Enable TTS readback'}
          title={
            ttsEnabled
              ? 'TTS readback enabled'
              : 'Enable TTS readback of agent responses'
          }
        >
          {ttsEnabled ? (
            <Volume2 className="w-5 h-5" />
          ) : (
            <VolumeX className="w-5 h-5" />
          )}
        </button>
      </header>

      {/* Voice Mode Indicator (US-087) */}
      {voiceModeActive && (
        <div
          className="flex items-center justify-center gap-3 px-4 py-2 bg-green-50 dark:bg-green-950 border-b cursor-pointer"
          onClick={handleVoiceModeInterrupt}
          role="button"
          tabIndex={0}
          aria-label="Tap to interrupt agent and speak"
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') handleVoiceModeInterrupt();
          }}
        >
          {/* VAD level indicator */}
          <div className="flex items-center gap-1" aria-hidden="true">
            {[...Array(5)].map((_, i) => (
              <div
                key={i}
                className={`w-1 rounded-full transition-all duration-150 ${
                  vadLevel > i * 20
                    ? 'bg-green-500'
                    : 'bg-gray-300 dark:bg-gray-600'
                }`}
                style={{
                  height: `${8 + i * 3}px`,
                }}
              />
            ))}
          </div>

          <span className="text-sm font-medium text-green-700 dark:text-green-300">
            {tts.isSpeaking
              ? 'Agent speaking — tap to interrupt'
              : isTranscribing
                ? 'Transcribing...'
                : isSending
                  ? 'Thinking...'
                  : 'Listening...'}
          </span>

          {tts.isSpeaking && (
            <div className="flex gap-0.5" aria-hidden="true">
              {[...Array(3)].map((_, i) => (
                <div
                  key={i}
                  className="w-1 bg-green-500 rounded-full animate-pulse"
                  style={{
                    height: '12px',
                    animationDelay: `${i * 150}ms`,
                  }}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Messages Area */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {loadingHistory ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-primary" />
            <span className="ml-2 text-sm text-muted-foreground">
              Loading conversation...
            </span>
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <Bot className="w-16 h-16 text-primary/30 mb-4" />
            <h2 className="text-lg font-medium text-muted-foreground mb-2">
              Start a conversation
            </h2>
            <p className="text-sm text-muted-foreground max-w-md">
              Chat with PicoClaw about{' '}
              <span className="font-medium">{project.name}</span>. The agent
              has context about your project and can help with development
              tasks.
            </p>
          </div>
        ) : (
          messages.map((msg) => (
            <ChatBubble key={msg.id} message={msg} />
          ))
        )}

        {/* Sending indicator */}
        {isSending && (
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4 text-primary" />
            </div>
            <div className="bg-gray-100 dark:bg-gray-800 rounded-2xl rounded-tl-sm px-4 py-3">
              <div className="flex items-center gap-1">
                <div className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" />
                <div
                  className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"
                  style={{ animationDelay: '0.15s' }}
                />
                <div
                  className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"
                  style={{ animationDelay: '0.3s' }}
                />
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Error display */}
      {error && (
        <div className="mx-4 mb-2 px-4 py-2 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-lg flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
          <p className="text-sm text-red-700 dark:text-red-300 flex-1">
            {error}
          </p>
          <button
            onClick={() => setError(null)}
            className="text-red-500 hover:text-red-700 text-sm font-medium"
            aria-label="Dismiss error"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Input Area */}
      {!voiceModeActive && (
        <form
          onSubmit={handleSubmit}
          className="border-t px-4 py-3 shrink-0"
        >
          <div className="flex items-end gap-2">
            {/* Mic button (US-086) */}
            <button
              type="button"
              onClick={isRecording ? stopRecording : startRecording}
              disabled={isSending || isTranscribing}
              className={`
                shrink-0 w-10 h-10 rounded-full flex items-center justify-center
                transition-all duration-200
                focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500
                disabled:opacity-50 disabled:cursor-not-allowed
                ${
                  isRecording
                    ? 'bg-red-500 hover:bg-red-600 text-white animate-pulse'
                    : isTranscribing
                      ? 'bg-gray-200 dark:bg-gray-700 text-gray-500'
                      : 'bg-gray-200 hover:bg-gray-300 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-300'
                }
              `}
              aria-label={
                isRecording
                  ? 'Stop recording'
                  : isTranscribing
                    ? 'Transcribing audio...'
                    : 'Start voice input'
              }
              title={
                isRecording
                  ? 'Stop recording'
                  : isTranscribing
                    ? 'Transcribing...'
                    : 'Voice input'
              }
            >
              {isTranscribing ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : isRecording ? (
                <MicOff className="w-5 h-5" />
              ) : (
                <Mic className="w-5 h-5" />
              )}
            </button>

            {/* Text input */}
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Type a message..."
              rows={1}
              disabled={isSending}
              className="
                flex-1 resize-none rounded-xl border px-4 py-2.5
                focus:outline-none focus:ring-2 focus:ring-primary
                disabled:opacity-50
                max-h-32 min-h-[2.75rem]
                bg-background
              "
              style={{
                height: 'auto',
                overflow: input.split('\n').length > 3 ? 'auto' : 'hidden',
              }}
              onInput={(e) => {
                const target = e.target as HTMLTextAreaElement;
                target.style.height = 'auto';
                target.style.height = `${Math.min(target.scrollHeight, 128)}px`;
              }}
              aria-label="Message input"
            />

            {/* Send button */}
            <button
              type="submit"
              disabled={!input.trim() || isSending}
              className="
                shrink-0 w-10 h-10 rounded-full flex items-center justify-center
                bg-primary text-primary-foreground
                hover:bg-primary/90
                disabled:opacity-50 disabled:cursor-not-allowed
                transition-all duration-200
                focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary
              "
              aria-label="Send message"
            >
              {isSending ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Send className="w-5 h-5" />
              )}
            </button>
          </div>

          <p className="text-xs text-muted-foreground mt-1.5 pl-12">
            Press Enter to send, Shift+Enter for new line
          </p>
        </form>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Chat Bubble Sub-Component
// ---------------------------------------------------------------------------

function ChatBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === 'user';
  const isSystem = message.role === 'system';

  if (isSystem) {
    return (
      <div className="flex justify-center">
        <p className="text-xs text-muted-foreground bg-gray-100 dark:bg-gray-800 rounded-full px-4 py-1">
          {message.content}
        </p>
      </div>
    );
  }

  return (
    <div
      className={`flex items-start gap-3 ${isUser ? 'flex-row-reverse' : ''}`}
    >
      {/* Avatar */}
      <div
        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
          isUser
            ? 'bg-primary text-primary-foreground'
            : 'bg-primary/10'
        }`}
      >
        {isUser ? (
          <User className="w-4 h-4" />
        ) : (
          <Bot className="w-4 h-4 text-primary" />
        )}
      </div>

      {/* Bubble */}
      <div
        className={`
          max-w-[75%] rounded-2xl px-4 py-3
          ${
            isUser
              ? 'bg-primary text-primary-foreground rounded-tr-sm'
              : 'bg-gray-100 dark:bg-gray-800 rounded-tl-sm'
          }
        `}
      >
        <p className="text-sm whitespace-pre-wrap break-words">
          {message.content}
        </p>

        {/* Tools used badge */}
        {message.toolsUsed && message.toolsUsed.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {message.toolsUsed.map((tool) => (
              <span
                key={tool}
                className="text-[10px] px-1.5 py-0.5 rounded bg-black/10 text-black/60 dark:bg-white/10 dark:text-white/60"
              >
                {tool}
              </span>
            ))}
          </div>
        )}

        {/* Model badge (US-025) — shows for agent messages when model info available */}
        {!isUser && message.modelUsed && (
          <div className="mt-2 flex items-center gap-1.5">
            <span
              className={`
                text-[10px] px-1.5 py-0.5 rounded flex items-center gap-1
                ${
                  message.modelSwitched
                    ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'
                    : 'bg-gray-100 text-gray-500 dark:bg-gray-700/50 dark:text-gray-400'
                }
              `}
              title={`${message.modelUsed.provider}/${message.modelUsed.model} (${message.modelUsed.tier} tier)`}
            >
              {message.modelSwitched && (
                <svg
                  className="w-2.5 h-2.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 2L2 7l10 5 10-5-10-5z" />
                  <path d="M2 17l10 5 10-5" />
                  <path d="M2 12l10 5 10-5" />
                </svg>
              )}
              {getModelDisplayName(message.modelUsed)}
            </span>
          </div>
        )}

        {/* Timestamp */}
        <p
          className={`text-[10px] mt-1 ${
            isUser ? 'text-primary-foreground/60' : 'text-muted-foreground'
          }`}
        >
          {new Date(message.createdAt).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Audio Utility — Convert Float32Array PCM to WAV Blob
// ---------------------------------------------------------------------------

function float32ToWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  // WAV header
  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeString(view, 36, 'data');
  view.setUint32(40, samples.length * 2, true);

  // PCM data
  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function writeString(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

// ---------------------------------------------------------------------------
// Model Display Name Helper (US-025)
// ---------------------------------------------------------------------------

function getModelDisplayName(modelUsed: {
  provider: string;
  model: string;
  tier: string;
}): string {
  // Extract a short, friendly name from the full model ID
  const model = modelUsed.model;

  // Common patterns: anthropic/claude-sonnet-4.5 -> Claude Sonnet 4.5
  if (model.includes('claude')) {
    if (model.includes('opus')) return 'Claude Opus';
    if (model.includes('sonnet')) return 'Claude Sonnet';
    if (model.includes('haiku')) return 'Claude Haiku';
    return 'Claude';
  }
  if (model.includes('gpt-4.1')) return 'GPT-4.1';
  if (model.includes('gpt-4o') || model.includes('4o')) return 'GPT-4o';
  if (model.includes('o3-pro')) return 'o3 Pro';
  if (model.includes('o3')) return 'o3';
  if (model.includes('o4-mini')) return 'o4 Mini';
  if (model.includes('gemini-3')) return 'Gemini 3';
  if (model.includes('gemini-2.5')) return 'Gemini 2.5';
  if (model.includes('gemini')) return 'Gemini';
  if (model.includes('deepseek')) return 'DeepSeek';

  // Fallback: use provider name + tier
  const providerName =
    modelUsed.provider.charAt(0).toUpperCase() + modelUsed.provider.slice(1);
  return `${providerName} (${modelUsed.tier})`;
}
