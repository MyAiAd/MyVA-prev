'use client';

import { useState, useRef, useCallback } from 'react';

interface UseTTSOptions {
  enabled?: boolean;
  voiceId?: string;
  onComplete?: () => void;
  onError?: (error: string) => void;
}

/**
 * Simple TTS hook for reading static prompts aloud
 * Uses Kokoro TTS service
 */
export function useTTS({ 
  enabled = false, 
  voiceId = 'af_heart',
  onComplete,
  onError 
}: UseTTSOptions = {}) {
  const [isSpeaking, setIsSpeaking] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const speak = useCallback(async (text: string) => {
    if (!enabled || !text.trim()) return;

    try {
      // Stop any current playback
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }

      setIsSpeaking(true);

      // Get Kokoro service URL from environment
      const kokoroServiceUrl = process.env.NEXT_PUBLIC_KOKORO_SERVICE_URL || 'http://localhost:8001';

      // Request TTS audio from Kokoro service
      const response = await fetch(`${kokoroServiceUrl}/synthesize`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          text,
          voice: voiceId,
        }),
      });

      if (!response.ok) {
        throw new Error(`TTS service error: ${response.status}`);
      }

      // Get audio blob
      const audioBlob = await response.blob();
      const audioUrl = URL.createObjectURL(audioBlob);

      // Create and play audio element
      const audio = new Audio(audioUrl);
      audioRef.current = audio;

      audio.onended = () => {
        setIsSpeaking(false);
        URL.revokeObjectURL(audioUrl);
        audioRef.current = null;
        onComplete?.();
      };

      audio.onerror = () => {
        setIsSpeaking(false);
        URL.revokeObjectURL(audioUrl);
        audioRef.current = null;
        onError?.('Audio playback failed');
      };

      await audio.play();
    } catch (error) {
      console.error('TTS error:', error);
      setIsSpeaking(false);
      onError?.(error instanceof Error ? error.message : 'TTS failed');
    }
  }, [enabled, voiceId, onComplete, onError]);

  const stop = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setIsSpeaking(false);
  }, []);

  return {
    speak,
    stop,
    isSpeaking,
  };
}
