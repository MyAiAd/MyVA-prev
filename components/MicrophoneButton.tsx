'use client';

import { useState, useRef, useCallback } from 'react';
import { Mic, MicOff, Loader2 } from 'lucide-react';

interface MicrophoneButtonProps {
  onTranscript: (text: string) => void;
  onError?: (error: string) => void;
  className?: string;
  disabled?: boolean;
}

/**
 * Reusable microphone button component for voice input
 * Only rendered when API key is stored in Vault
 * Uses MediaRecorder API with WebM/Opus codec
 * Sends audio to Whisper endpoint for transcription
 */
export function MicrophoneButton({
  onTranscript,
  onError,
  className = '',
  disabled = false,
}: MicrophoneButtonProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const silenceTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const startRecording = useCallback(async () => {
    try {
      // Request microphone access
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        } 
      });

      // Check for supported audio format
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4';

      const mediaRecorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        // Stop all tracks
        stream.getTracks().forEach(track => track.stop());

        // Clear silence timeout
        if (silenceTimeoutRef.current) {
          clearTimeout(silenceTimeoutRef.current);
          silenceTimeoutRef.current = null;
        }

        // Combine audio chunks into blob
        const audioBlob = new Blob(audioChunksRef.current, { type: mimeType });
        
        // Only process if we have audio data
        if (audioBlob.size > 0) {
          await transcribeAudio(audioBlob);
        }
        
        audioChunksRef.current = [];
      };

      mediaRecorder.start();
      setIsRecording(true);

      // Set silence timeout (10 seconds)
      silenceTimeoutRef.current = setTimeout(() => {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
          stopRecording();
        }
      }, 10000);

    } catch (error) {
      console.error('Error starting recording:', error);
      const errorMessage = error instanceof Error 
        ? error.message 
        : 'Failed to access microphone';
      onError?.(errorMessage);
    }
  }, [onError]);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
    }
  }, []);

  const transcribeAudio = async (audioBlob: Blob) => {
    setIsProcessing(true);

    try {
      // Send audio to transcription endpoint
      const response = await fetch('/api/transcribe', {
        method: 'POST',
        body: audioBlob,
        headers: {
          'Content-Type': audioBlob.type,
        },
      });

      if (!response.ok) {
        throw new Error(`Transcription failed: ${response.status}`);
      }

      const result = await response.json();
      
      if (result.error) {
        throw new Error(result.error);
      }

      // Check for hallucination filtering
      if (result.hallucination_filtered) {
        onError?.('Audio was too short or unclear. Please try again.');
        return;
      }

      const transcript = result.transcript?.trim() || '';
      
      if (transcript) {
        onTranscript(transcript);
      } else {
        onError?.('No speech detected. Please try again.');
      }
    } catch (error) {
      console.error('Transcription error:', error);
      const errorMessage = error instanceof Error 
        ? error.message 
        : 'Transcription failed';
      onError?.(errorMessage);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleClick = () => {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={disabled || isProcessing}
      className={`
        inline-flex items-center justify-center
        w-10 h-10 rounded-full
        transition-all duration-200
        focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500
        disabled:opacity-50 disabled:cursor-not-allowed
        ${isRecording 
          ? 'bg-red-500 hover:bg-red-600 text-white animate-pulse' 
          : 'bg-gray-200 hover:bg-gray-300 dark:bg-gray-700 dark:hover:bg-gray-600 text-gray-700 dark:text-gray-300'
        }
        ${className}
      `}
      aria-label={isRecording ? 'Stop recording' : 'Start recording'}
      title={isRecording ? 'Stop recording' : 'Start voice input'}
    >
      {isProcessing ? (
        <Loader2 className="w-5 h-5 animate-spin" />
      ) : isRecording ? (
        <MicOff className="w-5 h-5" />
      ) : (
        <Mic className="w-5 h-5" />
      )}
    </button>
  );
}

/**
 * Hook to check if voice input is available
 * Checks for API key in user settings
 */
export function useVoiceInputAvailable() {
  // In a real implementation, this would check if the user has an API key stored
  // For now, we'll check if the browser supports the required APIs
  const [isAvailable, setIsAvailable] = useState(false);

  // Check browser support
  useCallback(() => {
    const hasMediaDevices = typeof navigator !== 'undefined' && 
                           'mediaDevices' in navigator && 
                           'getUserMedia' in navigator.mediaDevices;
    const hasMediaRecorder = typeof MediaRecorder !== 'undefined';
    
    setIsAvailable(hasMediaDevices && hasMediaRecorder);
  }, []);

  return isAvailable;
}
