'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/lib/auth';
import { useTheme } from '@/lib/theme';
import { createClient } from '@/lib/database';
import { useNotifications } from '@/services/notification/notification.service';
import { AccessibilityService } from '@/services/accessibility/accessibility.service';
import { GDPRService } from '@/services/gdpr/gdpr.service';
import TwoFactorAuth from '@/components/auth/TwoFactorAuth';
import AccountabilityPartnersSection from '@/components/settings/AccountabilityPartnersSection';
import { GitHubConnectionSection } from '@/components/settings/GitHubConnectionSection';
import { ConnectionsSection } from '@/components/settings/ConnectionsSection';
import { OverviewSection } from '@/components/settings/OverviewSection';
import { OverviewRow } from '@/components/settings/OverviewRow';
import { OverviewTiles } from '@/components/settings/OverviewTiles';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Settings, User, Bell, Shield, CreditCard, Globe, Moon, Sun, Check, X, AlertCircle, Eye, Type, Contrast, MousePointer, Download, Trash2, Lock, Cookie, Beaker, Brain, KeyRound, Plug, Link2 } from 'lucide-react';
import { ThemeDropdown } from '@/components/theme/ThemeDropdown';
import { ThemePreviewCard } from '@/components/theme/ThemePreviewCard';
import { themes } from '@/lib/themes';

interface FormState {
  loading: boolean;
  success: boolean;
  error: string;
}

interface PasswordData {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

interface ProfileData {
  firstName: string;
  lastName: string;
  email: string;
  bio: string;
}

interface AccessibilitySettings {
  highContrast: boolean;
  fontSize: string;
  reducedMotion: boolean;
  keyboardNavigation: boolean;
  screenReaderMode: boolean;
  loading: boolean;
}

interface GDPRSettings {
  cookiesAccepted: boolean;
  analyticsConsent: boolean;
  marketingConsent: boolean;
  functionalConsent: boolean;
  dataRetention: string;
  loading: boolean;
}

export default function SettingsPage() {
  const { profile, user, loading } = useAuth();
  const { isDarkMode, toggleDarkMode, theme, setTheme, glassEnabled, setGlassEnabled, glassIntensity, setGlassIntensity, glassAutoDisableMobile, setGlassAutoDisableMobile } = useTheme();
  const supabase = createClient();
  
  // Services
  const accessibilityService = AccessibilityService.getInstance();
  const gdprService = GDPRService.getInstance();
  
  // Notifications integration
  const {
    isSupported,
    permission,
    subscribe,
    unsubscribe,
    getPreferences,
    updatePreferences
  } = useNotifications();

  // Form states
  const [profileState, setProfileState] = useState<FormState>({ loading: false, success: false, error: '' });
  const [passwordState, setPasswordState] = useState<FormState>({ loading: false, success: false, error: '' });
  const [notificationState, setNotificationState] = useState<FormState>({ loading: false, success: false, error: '' });
  const [apiKeyState, setApiKeyState] = useState<FormState>({ loading: false, success: false, error: '' });
  
  // Form data
  const [profileData, setProfileData] = useState<ProfileData>({
    firstName: profile?.first_name || '',
    lastName: profile?.last_name || '',
    email: profile?.email || '',
    bio: (profile as any)?.bio || ''
  });

  const [passwordData, setPasswordData] = useState<PasswordData>({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });

  // Notification preferences - now connected to backend
  const [notifications, setNotifications] = useState({
    email: false,
    push: false,
    sms: false,
    loading: true
  });

  // Accessibility state
  const [accessibilitySettings, setAccessibilitySettings] = useState<AccessibilitySettings>({
    highContrast: false,
    fontSize: 'medium',
    reducedMotion: false,
    keyboardNavigation: false,
    screenReaderMode: false,
    loading: true
  });

  // GDPR state
  const [gdprSettings, setGDPRSettings] = useState<GDPRSettings>({
    cookiesAccepted: false,
    analyticsConsent: false,
    marketingConsent: false,
    functionalConsent: false,
    dataRetention: '2-years',
    loading: true
  });

  // OpenRouter API Key state
  const [apiKey, setApiKey] = useState('');
  const [hasApiKey, setHasApiKey] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [myvaStatus, setMyvaStatus] = useState<{
    loading: boolean;
    configured: boolean;
    providers: number;
    tools: number;
    channels: number;
    mcpServers: number;
  }>({
    loading: true,
    configured: false,
    providers: 0,
    tools: 0,
    channels: 0,
    mcpServers: 0,
  });
  const [importingMyVA, setImportingMyVA] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [showOpenRouterEditor, setShowOpenRouterEditor] = useState(false);
  const [showGithubConnectionDetails, setShowGithubConnectionDetails] = useState(false);

  // TTS (Text-to-Speech) settings - US-062
  const [ttsEnabled, setTtsEnabled] = useState(false);

  // Auto-escalation setting - US-024
  const [autoEscalation, setAutoEscalation] = useState(false);
  const [autoEscalationLoading, setAutoEscalationLoading] = useState(false);

  // Load TTS setting from profile
  useEffect(() => {
    if (profile?.settings) {
      setTtsEnabled(profile.settings.tts_enabled === true);
    }
  }, [profile?.settings]);

  // Labs toggle states - Voice settings removed with therapy code
  const [labsToggles, setLabsToggles] = useState({
    v2TreatmentDemo: true,
    v3TreatmentDemo: true,
    v4TreatmentDemo: true
  });

  // Load notification preferences on component mount
  useEffect(() => {
    let isMounted = true;
    let timeoutId: NodeJS.Timeout | undefined;

    const loadNotificationPreferences = async () => {
      try {
        console.log('Loading notification preferences for user:', user?.id);
        console.log('Auth loading state:', loading);
        console.log('User object:', user);
        
        // Wait longer to ensure authentication is fully established
        await new Promise(resolve => setTimeout(resolve, 500));
        
        // Check if component is still mounted
        if (!isMounted) return;
        
        const preferences = await getPreferences();
        console.log('Received preferences:', preferences);
        
        // Only update state if component is still mounted
        if (isMounted) {
          setNotifications({
            email: preferences.email_notifications_enabled || false,
            push: preferences.browser_notifications_enabled || false,
            sms: preferences.sms_notifications_enabled || false,
            loading: false
          });
        }
      } catch (error) {
        console.error('Failed to load notification preferences:', error);
        // Only update state if component is still mounted
        if (isMounted) {
          setNotifications(prev => ({ ...prev, loading: false }));
        }
      }
    };

    // Only load preferences when user is available and auth is not loading
    // Add debouncing to prevent rapid successive calls
    if (user && !loading) {
      // Clear any existing timeout
      if (timeoutId) clearTimeout(timeoutId);
      
      // Debounce the API call
      timeoutId = setTimeout(() => {
        if (isMounted) {
          loadNotificationPreferences();
        }
      }, 100);
    }

    // Cleanup function
    return () => {
      isMounted = false;
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [user, loading]); // Removed getPreferences from dependencies to prevent infinite loop

  // Load accessibility settings
  useEffect(() => {
    const loadAccessibilitySettings = () => {
      try {
        const settings = accessibilityService.getPreferences();
        setAccessibilitySettings({
          highContrast: settings.highContrast,
          fontSize: settings.fontSize,
          reducedMotion: settings.reducedMotion,
          keyboardNavigation: settings.keyboardNavigation,
          screenReaderMode: settings.screenReaderOptimized,
          loading: false
        });
      } catch (error) {
        console.error('Failed to load accessibility settings:', error);
        setAccessibilitySettings(prev => ({ ...prev, loading: false }));
      }
    };

    if (user) {
      loadAccessibilitySettings();
    }
  }, [user]);

  // Re-sync accessibility settings when they change
  useEffect(() => {
    const syncAccessibilitySettings = () => {
      try {
        const settings = accessibilityService.getPreferences();
        setAccessibilitySettings(prev => ({
          ...prev,
          highContrast: settings.highContrast,
          fontSize: settings.fontSize,
          reducedMotion: settings.reducedMotion,
          keyboardNavigation: settings.keyboardNavigation,
          screenReaderMode: settings.screenReaderOptimized,
        }));
      } catch (error) {
        console.error('Failed to sync accessibility settings:', error);
      }
    };

    // Listen for storage changes to sync across tabs
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'accessibility-preferences') {
        syncAccessibilitySettings();
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  // Load GDPR settings
  useEffect(() => {
    const loadGDPRSettings = () => {
      try {
        const consent = gdprService.getCookieConsent();
        setGDPRSettings({
          cookiesAccepted: consent?.essential || false,
          analyticsConsent: consent?.analytics || false,
          marketingConsent: consent?.marketing || false,
          functionalConsent: consent?.functional || false,
          dataRetention: '2-years', // Default value
          loading: false
        });
      } catch (error) {
        console.error('Failed to load GDPR settings:', error);
        setGDPRSettings(prev => ({ ...prev, loading: false }));
      }
    };

    if (user) {
      loadGDPRSettings();
    }
  }, [user]);

  // V4 Voice settings removed with therapy code - useEffect removed

  // Handle notification toggle changes
  const handleNotificationToggle = async (type: 'email' | 'push' | 'sms', enabled: boolean) => {
    console.log(`Toggling ${type} notification to ${enabled}`);
    setNotificationState({ loading: true, success: false, error: '' });
    
    try {
      if (type === 'push') {
        if (enabled) {
          // Check browser support
          if (!isSupported) {
            throw new Error('Push notifications are not supported in this browser');
          }
          
          console.log('Requesting push notification permission and subscription...');
          
          // Request permission and subscribe
          try {
            await subscribe();
            console.log('Push subscription successful');
          } catch (subscribeError: any) {
            console.error('Push subscription failed:', subscribeError);
            
            // If permission was denied, don't enable the toggle
            if (permission === 'denied') {
              throw new Error('Push notifications were blocked. Please enable them in your browser settings and refresh the page.');
            }
            
            throw subscribeError;
          }
        } else {
          console.log('Unsubscribing from push notifications...');
          // Unsubscribe from push notifications
          await unsubscribe();
        }
      }

      console.log('Updating preferences in backend...');
      
      // Update preferences in backend
      const updateData: any = {};
      if (type === 'email') updateData.email_notifications_enabled = enabled;
      if (type === 'push') updateData.browser_notifications_enabled = enabled;
      if (type === 'sms') updateData.sms_notifications_enabled = enabled;
      
      await updatePreferences(updateData);

      // Update local state
      setNotifications(prev => ({ ...prev, [type]: enabled }));
      setNotificationState({ loading: false, success: true, error: '' });
      
      console.log(`${type} notification toggle updated successfully`);
      
      // Clear success message after 3 seconds
      setTimeout(() => setNotificationState(prev => ({ ...prev, success: false })), 3000);
    } catch (error: any) {
      console.error(`Failed to update ${type} notification preferences:`, error);
      setNotificationState({ 
        loading: false, 
        success: false, 
        error: error.message || 'Failed to update notification preferences' 
      });
      
      // Reset the toggle state on error
      setNotifications(prev => ({ ...prev, [type]: !enabled }));
    }
  };

  // Handle test notification
  const handleTestNotification = async () => {
    setNotificationState({ loading: true, success: false, error: '' });
    
    try {
      const response = await fetch('/api/notifications/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          title: 'Test Notification',
          body: 'This is a test notification from MyAi. Your notifications are working!'
        })
      });

      const data = await response.json();

      if (response.ok) {
        setNotificationState({ 
          loading: false, 
          success: true, 
          error: '' 
        });
        setTimeout(() => setNotificationState(prev => ({ ...prev, success: false })), 5000);
      } else {
        throw new Error(data.error || 'Failed to send test notification');
      }
    } catch (error: any) {
      setNotificationState({ 
        loading: false, 
        success: false, 
        error: error.message || 'Failed to send test notification' 
      });
    }
  };

  // Handle accessibility setting changes
  const handleAccessibilityChange = (setting: keyof AccessibilitySettings, value: any) => {
    const originalValue = accessibilitySettings[setting];
    
    try {
      // Update local state first
      setAccessibilitySettings(prev => ({ ...prev, [setting]: value }));
      
      // Build new preferences object with updated value
      const newPreferences = {
        highContrast: setting === 'highContrast' ? value : accessibilitySettings.highContrast,
        fontSize: setting === 'fontSize' ? value : accessibilitySettings.fontSize as 'small' | 'medium' | 'large' | 'xlarge',
        reducedMotion: setting === 'reducedMotion' ? value : accessibilitySettings.reducedMotion,
        keyboardNavigation: setting === 'keyboardNavigation' ? value : accessibilitySettings.keyboardNavigation,
        screenReaderOptimized: setting === 'screenReaderMode' ? value : accessibilitySettings.screenReaderMode,
      };
      
      // Update the accessibility service
      accessibilityService.updatePreferences(newPreferences);
    } catch (error) {
      console.error('Failed to update accessibility setting:', error);
      // Revert the change to original value
      setAccessibilitySettings(prev => ({ ...prev, [setting]: originalValue }));
    }
  };

  // Handle GDPR consent changes
  const handleGDPRConsentChange = async (consentType: string, value: boolean) => {
    try {
      setGDPRSettings(prev => ({ ...prev, [`${consentType}Consent`]: value }));
      
      // Get current consent state and update the specific type
      const currentConsent = gdprService.getCookieConsent() || {};
      const newConsent = {
        ...currentConsent,
        [consentType]: value
      };
      
      await gdprService.setCookieConsent(newConsent);
    } catch (error) {
      console.error('Failed to update GDPR consent:', error);
      // Revert the change
      setGDPRSettings(prev => ({ ...prev, [`${consentType}Consent`]: !value }));
    }
  };

  // Handle data export
  const handleDataExport = async () => {
    try {
      const response = await fetch('/api/gdpr/data-export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      
      if (response.ok) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'my-data-export.json';
        a.click();
        window.URL.revokeObjectURL(url);
      }
    } catch (error) {
      console.error('Failed to export data:', error);
      alert('Failed to export data. Please try again.');
    }
  };

  // Handle data deletion
  const handleDataDeletion = async () => {
    if (!confirm('Are you sure you want to delete all your data? This action cannot be undone.')) {
      return;
    }
    
    try {
      const response = await fetch('/api/gdpr/data-deletion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      
      if (response.ok) {
        alert('Data deletion request submitted. Your data will be deleted within 30 days.');
      }
    } catch (error) {
      console.error('Failed to request data deletion:', error);
      alert('Failed to request data deletion. Please try again.');
    }
  };

  // Handle labs toggle changes
  const handleLabsToggle = (demoKey: keyof typeof labsToggles) => {
    setLabsToggles(prev => ({
      ...prev,
      [demoKey]: !prev[demoKey]
    }));
  };

  // V4 handler functions removed with therapy code

  // Update profile data
  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileState({ loading: true, success: false, error: '' });

    try {
      // Update Supabase auth user
      const { error: authError } = await supabase.auth.updateUser({
        email: profileData.email,
        data: {
          first_name: profileData.firstName,
          last_name: profileData.lastName
        }
      });

      if (authError) throw authError;

      // Update profile in database
      const updateData: any = {
        first_name: profileData.firstName,
        last_name: profileData.lastName,
        email: profileData.email
      };
      
      // Only include bio if it's not empty
      if (profileData.bio.trim()) {
        updateData.bio = profileData.bio;
      }

      const { error: profileError } = await supabase
        .from('profiles')
        .update(updateData)
        .eq('id', user?.id);

      if (profileError) throw profileError;

      setProfileState({ loading: false, success: true, error: '' });
      setTimeout(() => setProfileState(prev => ({ ...prev, success: false })), 3000);
    } catch (error: any) {
      setProfileState({ loading: false, success: false, error: error.message });
    }
  };

  // Update password
  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordState({ loading: true, success: false, error: '' });

    // Validation
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      setPasswordState({ loading: false, success: false, error: 'New passwords do not match' });
      return;
    }

    if (passwordData.newPassword.length < 6) {
      setPasswordState({ loading: false, success: false, error: 'Password must be at least 6 characters long' });
      return;
    }

    try {
      const { error } = await supabase.auth.updateUser({
        password: passwordData.newPassword
      });

      if (error) throw error;

      setPasswordState({ loading: false, success: true, error: '' });
      setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setTimeout(() => setPasswordState(prev => ({ ...prev, success: false })), 3000);
    } catch (error: any) {
      setPasswordState({ loading: false, success: false, error: error.message });
    }
  };

  // Handle account deletion
  const handleDeleteAccount = async () => {
    if (!confirm('Are you sure you want to delete your account? This action cannot be undone.')) {
      return;
    }
    
    const doubleConfirm = prompt('Type "DELETE" to confirm account deletion:');
    if (doubleConfirm !== 'DELETE') {
      alert('Account deletion cancelled.');
      return;
    }

    try {
      // This would typically involve a server-side process
      alert('Account deletion requested. Please contact support to complete this process.');
    } catch (error: any) {
      alert('Error requesting account deletion: ' + error.message);
    }
  };

  // OpenRouter API Key handlers
  const handleSaveApiKey = async () => {
    if (!apiKey.trim()) {
      setApiKeyState({ loading: false, success: false, error: 'API key cannot be empty' });
      return;
    }

    setApiKeyState({ loading: true, success: false, error: '' });
    setTestResult(null);

    try {
      const response = await fetch('/api/settings/openrouter-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: apiKey.trim() })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to save API key');
      }

      setApiKeyState({ loading: false, success: true, error: '' });
      setHasApiKey(true);
      setApiKey(''); // Clear input after successful save
      
      setTimeout(() => {
        setApiKeyState({ loading: false, success: false, error: '' });
      }, 3000);
    } catch (error) {
      setApiKeyState({ 
        loading: false, 
        success: false, 
        error: error instanceof Error ? error.message : 'Failed to save API key'
      });
    }
  };

  const handleRemoveApiKey = async () => {
    if (!confirm('Are you sure you want to remove your OpenRouter API key?')) {
      return;
    }

    setApiKeyState({ loading: true, success: false, error: '' });

    try {
      const response = await fetch('/api/settings/openrouter-key', {
        method: 'DELETE'
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to remove API key');
      }

      setApiKeyState({ loading: false, success: true, error: '' });
      setHasApiKey(false);
      setApiKey('');
      setTestResult(null);
      
      setTimeout(() => {
        setApiKeyState({ loading: false, success: false, error: '' });
      }, 3000);
    } catch (error) {
      setApiKeyState({ 
        loading: false, 
        success: false, 
        error: error instanceof Error ? error.message : 'Failed to remove API key'
      });
    }
  };

  const handleTestConnection = async () => {
    setIsTestingConnection(true);
    setTestResult(null);

    try {
      const response = await fetch('/api/settings/test-openrouter', {
        method: 'POST'
      });

      const data = await response.json();

      setTestResult({
        success: data.success,
        message: data.message || data.error || 'Unknown response'
      });
    } catch (error) {
      setTestResult({
        success: false,
        message: error instanceof Error ? error.message : 'Failed to test connection'
      });
    } finally {
      setIsTestingConnection(false);
    }
  };

  // Check if API key exists on mount
  useEffect(() => {
    const checkApiKey = async () => {
      try {
        const response = await fetch('/api/settings/openrouter-key');
        if (response.ok) {
          const data = await response.json();
          setHasApiKey(data.exists);
        }
      } catch (error) {
        console.error('Error checking API key:', error);
      }
    };

    if (user) {
      checkApiKey();
    }
  }, [user]);

  useEffect(() => {
    const loadMyVAStatus = async () => {
      try {
        const response = await fetch('/api/onboarding/myva/status');
        if (!response.ok) {
          setMyvaStatus(prev => ({ ...prev, loading: false }));
          return;
        }
        const data = await response.json();
        const settings = data?.settings || {};
        const providers = settings?.agents?.providers?.length || 0;
        const tools = [settings?.web_tools?.brave?.enabled, settings?.web_tools?.duckduckgo?.enabled].filter(Boolean).length;
        const channels = [
          settings?.channels?.telegram?.enabled,
          settings?.channels?.discord?.enabled,
          settings?.channels?.slack?.enabled,
          settings?.channels?.email?.enabled,
        ].filter(Boolean).length;
        const mcpServers = settings?.mcp?.servers?.length || 0;

        setMyvaStatus({
          loading: false,
          configured: !!data?.onboarded || !!settings?.quick_start,
          providers,
          tools,
          channels,
          mcpServers,
        });
        // Load auto_escalation setting (US-024)
        setAutoEscalation(settings?.agents?.defaults?.auto_escalation === true);
      } catch (error) {
        console.error('Error loading MyVA status:', error);
        setMyvaStatus(prev => ({ ...prev, loading: false }));
      }
    };
    if (user) loadMyVAStatus();
  }, [user]);

  const handleExportMyVA = async () => {
    const response = await fetch('/api/onboarding/myva/export');
    if (!response.ok) {
      alert('Failed to export MyVA configuration');
      return;
    }
    const data = await response.json();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const date = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `myva-config-${date}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const handleImportMyVA = async (file?: File | null) => {
    if (!file) return;
    setImportingMyVA(true);
    try {
      const text = await file.text();
      const config = JSON.parse(text);

      const previewResponse = await fetch('/api/onboarding/myva/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config }),
      });
      const previewData = await previewResponse.json();
      if (!previewResponse.ok) throw new Error(previewData.message || 'Invalid import file');

      const confirmed = confirm(
        `Will update ${previewData.preview.providers} providers, ${previewData.preview.web_tools} web tools, ` +
        `${previewData.preview.channels} channels, ${previewData.preview.mcp_servers} MCP servers.\n\n` +
        'Secrets marked REDACTED will not be imported.\n\nApply import?'
      );
      if (!confirmed) return;

      const applyResponse = await fetch('/api/onboarding/myva/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config, confirm: true }),
      });
      const applyData = await applyResponse.json();
      if (!applyResponse.ok) throw new Error(applyData.message || 'Import failed');

      alert('MyVA configuration imported successfully');
      window.location.reload();
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Failed to import configuration');
    } finally {
      setImportingMyVA(false);
      if (importInputRef.current) importInputRef.current.value = '';
    }
  };

  const handleDeleteMyVAConfiguration = async () => {
    const confirmation = prompt(
      'This will permanently delete all MyVA configuration including API keys, tokens, provider settings, and preferences.\nType DELETE to confirm.'
    );
    if (confirmation !== 'DELETE') return;

    const response = await fetch('/api/onboarding/myva', { method: 'DELETE' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      alert(data.message || 'Failed to delete MyVA configuration');
      return;
    }
    alert('Configuration deleted. You can start fresh anytime.');
    window.location.reload();
  };

  const overviewTiles = [
    {
      label: 'Providers',
      value: myvaStatus.loading ? '-' : myvaStatus.providers,
      helpText: 'AI providers configured',
    },
    {
      label: 'Tools',
      value: myvaStatus.loading ? '-' : myvaStatus.tools,
      helpText: 'Web tools enabled',
    },
    {
      label: 'Channels',
      value: myvaStatus.loading ? '-' : myvaStatus.channels,
      helpText: 'Communication channels enabled',
    },
    {
      label: 'MCP Servers',
      value: myvaStatus.loading ? '-' : myvaStatus.mcpServers,
      helpText: 'Connected MCP servers',
    },
    {
      label: 'API Keys',
      value: hasApiKey ? 1 : 0,
      helpText: 'Keys configured',
    },
    {
      label: 'Overall',
      value: myvaStatus.loading ? 'Checking' : myvaStatus.configured ? 'Ready' : 'Needs setup',
      helpText: 'MyVA configuration status',
    },
  ];

  return (
    <TooltipProvider>
      <div className="min-h-screen bg-background p-4 sm:p-6 lg:p-8">
        {/* Header with Theme Dropdown */}
        <div className="mb-6 sm:mb-8 flex items-center justify-between">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Settings</h1>
            <p className="text-sm sm:text-base text-muted-foreground mt-1">Manage your account settings and preferences.</p>
          </div>
          
          {/* Quick Theme Dropdown */}
          <ThemeDropdown />
        </div>

      <div className="grid lg:grid-cols-3 gap-6 sm:gap-8">
        {/* Settings Navigation */}
        <div className="lg:col-span-1">
          <div className="bg-card rounded-lg shadow-sm border border-border p-4 sm:p-6">
            <h2 className="text-base sm:text-lg font-semibold text-foreground mb-4">Settings</h2>
            <nav className="grid grid-cols-2 gap-2 items-start">
              {/* Column 1 */}
              <a href="#overview" className="flex items-center !justify-start space-x-2 p-2 rounded-lg bg-primary/10 text-primary w-full min-w-[44px] min-h-[44px]">
                <Settings className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
                <span className="text-xs sm:text-sm text-left">Overview</span>
              </a>

              {/* Column 2 */}
              <a href="#agent-config" className="flex items-center !justify-start space-x-2 p-2 rounded-lg text-muted-foreground hover:bg-accent w-full min-w-[44px] min-h-[44px]">
                <Brain className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
                <span className="text-xs sm:text-sm text-left">AI Config</span>
              </a>

              {/* Column 1 */}
              <a href="#keys-connections" className="flex items-center !justify-start space-x-2 p-2 rounded-lg text-muted-foreground hover:bg-accent w-full min-w-[44px] min-h-[44px]">
                <KeyRound className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
                <span className="text-xs sm:text-sm text-left">Keys</span>
              </a>

              {/* Column 2 — Connections (n8n integrations) */}
              <a href="#connections" className="flex items-center !justify-start space-x-2 p-2 rounded-lg text-muted-foreground hover:bg-accent w-full min-w-[44px] min-h-[44px]">
                <Link2 className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
                <span className="text-xs sm:text-sm text-left">Connections</span>
              </a>

              {/* Column 2 */}
              <a href="#profile" className="flex items-center !justify-start space-x-2 p-2 rounded-lg text-muted-foreground hover:bg-accent w-full min-w-[44px] min-h-[44px]">
                <User className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
                <span className="text-xs sm:text-sm text-left">Profile</span>
              </a>

              {/* Column 1 */}
              <a href="#notifications" className="flex items-center !justify-start space-x-2 p-2 rounded-lg text-muted-foreground hover:bg-accent w-full min-w-[44px] min-h-[44px]">
                <Bell className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
                <span className="text-xs sm:text-sm text-left">Notifications</span>
              </a>
              
              {/* Voice section removed - therapy code removed */}
              
              {/* Column 2 */}
              <a href="#security" className="flex items-center !justify-start space-x-2 p-2 rounded-lg text-muted-foreground hover:bg-accent w-full min-w-[44px] min-h-[44px]">
                <Shield className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
                <span className="text-xs sm:text-sm text-left">Security</span>
              </a>
              
              {/* Column 2 */}
              <a href="#labs" className="flex items-center !justify-start space-x-2 p-2 rounded-lg text-muted-foreground hover:bg-accent w-full min-w-[44px] min-h-[44px]">
                <Beaker className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
                <span className="text-xs sm:text-sm text-left">Labs</span>
              </a>
              
              {/* Column 1 */}
              <a href="#preferences" className="flex items-center !justify-start space-x-2 p-2 rounded-lg text-muted-foreground hover:bg-accent w-full min-w-[44px] min-h-[44px]">
                <Settings className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
                <span className="text-xs sm:text-sm text-left">Preferences</span>
              </a>
              
              {/* Column 2 */}
              <a href="#accessibility" className="flex items-center !justify-start space-x-2 p-2 rounded-lg text-muted-foreground hover:bg-accent w-full min-w-[44px] min-h-[44px]">
                <Eye className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
                <span className="text-xs sm:text-sm text-left">Accessibility</span>
              </a>
              
              {/* Column 1 */}
              <a href="#privacy" className="flex items-center !justify-start space-x-2 p-2 rounded-lg text-muted-foreground hover:bg-accent w-full min-w-[44px] min-h-[44px]">
                <Lock className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
                <span className="text-xs sm:text-sm text-left">Privacy & Data</span>
              </a>
              
              {/* Column 2 */}
              <a href="/dashboard/subscription" className="flex items-center !justify-start space-x-2 p-2 rounded-lg text-muted-foreground hover:bg-accent w-full min-w-[44px] min-h-[44px]">
                <CreditCard className="h-4 w-4 sm:h-5 sm:w-5 flex-shrink-0" />
                <span className="text-xs sm:text-sm text-left">Subscription</span>
              </a>
            </nav>
          </div>
        </div>

        {/* Settings Content */}
        <div className="lg:col-span-2 space-y-6">
          <section id="overview" className="scroll-mt-20">
            <OverviewTiles tiles={overviewTiles} />
          </section>

          <OverviewSection
            title="AI / Agent Configuration"
            description="Monitor and manage your MyVA runtime configuration."
            className="scroll-mt-20"
          >
            <div id="agent-config" className="space-y-3">
              <OverviewRow
                title="Configuration status"
                description={myvaStatus.configured ? 'Your MyVA setup is ready.' : 'Finish setup to unlock full automation.'}
                statusLabel={myvaStatus.loading ? 'Checking' : myvaStatus.configured ? 'Active' : 'Pending'}
                statusVariant={myvaStatus.configured ? 'default' : 'outline'}
                actions={
                  <Button size="sm" onClick={() => (window.location.href = '/onboarding/myva')}>
                    Re-configure
                  </Button>
                }
              />
              <OverviewRow
                title="Providers"
                description="Model providers available to your agents."
                statusLabel={myvaStatus.loading ? 'Checking' : myvaStatus.providers > 0 ? `${myvaStatus.providers} active` : 'None'}
                statusVariant={myvaStatus.providers > 0 ? 'default' : 'outline'}
              />
              <OverviewRow
                title="Web tools"
                description="Search and utility tools enabled for automation."
                statusLabel={myvaStatus.loading ? 'Checking' : myvaStatus.tools > 0 ? `${myvaStatus.tools} active` : 'None'}
                statusVariant={myvaStatus.tools > 0 ? 'default' : 'outline'}
              />
              <OverviewRow
                title="Communication channels"
                description="Inbound and outbound delivery channels."
                statusLabel={myvaStatus.loading ? 'Checking' : myvaStatus.channels > 0 ? `${myvaStatus.channels} active` : 'None'}
                statusVariant={myvaStatus.channels > 0 ? 'default' : 'outline'}
              />
              <OverviewRow
                title="MCP servers"
                description="Connected MCP services and integrations."
                statusLabel={myvaStatus.loading ? 'Checking' : myvaStatus.mcpServers > 0 ? `${myvaStatus.mcpServers} active` : 'None'}
                statusVariant={myvaStatus.mcpServers > 0 ? 'default' : 'outline'}
                actions={
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" size="sm" onClick={handleExportMyVA}>
                      <Download className="h-4 w-4 mr-2" />
                      Export
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => importInputRef.current?.click()}
                      disabled={importingMyVA}
                    >
                      {importingMyVA ? 'Importing...' : 'Import'}
                    </Button>
                    <input
                      ref={importInputRef}
                      type="file"
                      accept="application/json"
                      className="hidden"
                      aria-label="Import MyVA configuration file"
                      title="Import MyVA configuration file"
                      onChange={(e) => handleImportMyVA(e.target.files?.[0])}
                    />
                  </div>
                }
              />
              <OverviewRow
                icon={<Brain className="h-4 w-4" />}
                title="AI auto-escalation"
                description="Allow the AI to switch to a more powerful model when it determines the task requires deeper reasoning."
                statusLabel={autoEscalation ? 'Enabled' : 'Disabled'}
                statusVariant={autoEscalation ? 'default' : 'outline'}
                actions={
                  <button
                    type="button"
                    id="auto-escalation-toggle"
                    aria-label="Toggle AI auto-escalation"
                    disabled={autoEscalationLoading}
                    onClick={async () => {
                      const newValue = !autoEscalation;
                      setAutoEscalationLoading(true);
                      try {
                        const response = await fetch('/api/onboarding/myva/agent-defaults', {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ auto_escalation: newValue }),
                        });
                        if (response.ok) {
                          setAutoEscalation(newValue);
                        } else {
                          console.error('Failed to update auto-escalation setting');
                        }
                      } catch (error) {
                        console.error('Error updating auto-escalation:', error);
                      } finally {
                        setAutoEscalationLoading(false);
                      }
                    }}
                    className={`
                      relative inline-flex h-6 w-11 items-center rounded-full
                      transition-colors focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2
                      ${autoEscalationLoading ? 'opacity-50 cursor-not-allowed' : ''}
                      ${autoEscalation ? 'bg-primary' : 'bg-gray-200 dark:bg-gray-700'}
                    `}
                  >
                    <span
                      className={`
                        inline-block h-4 w-4 transform rounded-full bg-white transition-transform
                        ${autoEscalation ? 'translate-x-6' : 'translate-x-1'}
                      `}
                    />
                  </button>
                }
              >
                <p className="text-xs text-muted-foreground">
                  When enabled, the AI can automatically upgrade to a higher-tier model (e.g., Claude Opus, o3) for complex reasoning tasks.
                  This may increase costs but can improve response quality for difficult problems.
                  <span className="font-medium text-amber-600 dark:text-amber-400"> Cost impact: Higher-tier models cost 5-20x more per request.</span>
                </p>
              </OverviewRow>
            </div>
          </OverviewSection>

          <OverviewSection
            title="Keys & Connections"
            description="Manage credentials and account connections used by MyVA."
            className="scroll-mt-20"
          >
            <div id="keys-connections" className="space-y-3">
              <OverviewRow
                icon={<KeyRound className="h-4 w-4" />}
                title="OpenRouter API key"
                description="Required for voice features, agent conversations, and model access."
                statusLabel={hasApiKey ? 'Active' : 'Missing'}
                statusVariant={hasApiKey ? 'default' : 'outline'}
                actions={
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant={hasApiKey ? 'outline' : 'default'}
                      onClick={() => setShowOpenRouterEditor((prev) => (hasApiKey ? !prev : true))}
                    >
                      {hasApiKey ? (showOpenRouterEditor ? 'Hide' : 'Update') : 'Configure'}
                    </Button>
                    {hasApiKey ? (
                      <>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={handleTestConnection}
                          disabled={isTestingConnection}
                        >
                          {isTestingConnection ? 'Testing...' : 'Test'}
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={handleRemoveApiKey}
                          disabled={apiKeyState.loading}
                        >
                          {apiKeyState.loading ? 'Removing...' : 'Remove'}
                        </Button>
                      </>
                    ) : null}
                  </div>
                }
              >
                {(!hasApiKey || showOpenRouterEditor) && (
                  <div className="space-y-3">
                    <Label htmlFor="openrouter-key-overview">OpenRouter API Key</Label>
                    <Input
                      id="openrouter-key-overview"
                      type="password"
                      placeholder="sk-or-v1-..."
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      className="font-mono text-sm"
                      aria-label="OpenRouter API Key"
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        onClick={handleSaveApiKey}
                        disabled={!apiKey.trim() || apiKeyState.loading}
                      >
                        {apiKeyState.loading ? 'Saving...' : 'Save API Key'}
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={handleTestConnection}
                        disabled={isTestingConnection}
                      >
                        {isTestingConnection ? 'Testing...' : 'Test Connection'}
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Get a key from{' '}
                      <a
                        href="https://openrouter.ai/keys"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary hover:underline"
                      >
                        openrouter.ai/keys
                      </a>
                    </p>
                  </div>
                )}
                {hasApiKey && (
                  <div className="flex items-center justify-between rounded-md bg-secondary/30 p-3">
                    <div>
                      <p className="font-medium text-foreground">Read prompts aloud</p>
                      <p className="text-sm text-muted-foreground">Enable Kokoro TTS for guided sessions.</p>
                    </div>
                    <button
                      type="button"
                      id="tts-toggle-overview"
                      aria-label="Toggle read prompts aloud"
                      onClick={async () => {
                        const newValue = !ttsEnabled;
                        setTtsEnabled(newValue);
                        try {
                          const { error } = await supabase
                            .from('users')
                            .update({
                              settings: {
                                ...profile?.settings,
                                tts_enabled: newValue
                              }
                            })
                            .eq('id', user?.id);
                          if (error) {
                            console.error('Error saving TTS setting:', error);
                          }
                        } catch (error) {
                          console.error('Error updating TTS setting:', error);
                        }
                      }}
                      className={`
                        relative inline-flex h-6 w-11 items-center rounded-full
                        transition-colors focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2
                        ${ttsEnabled ? 'bg-primary' : 'bg-gray-200 dark:bg-gray-700'}
                      `}
                    >
                      <span
                        className={`
                          inline-block h-4 w-4 transform rounded-full bg-white transition-transform
                          ${ttsEnabled ? 'translate-x-6' : 'translate-x-1'}
                        `}
                      />
                    </button>
                  </div>
                )}
                {apiKeyState.success && (
                  <div className="flex items-center space-x-2 rounded-md border border-green-200 bg-green-50 p-3 dark:border-green-800 dark:bg-green-900/20">
                    <Check className="h-5 w-5 text-green-600 dark:text-green-400" />
                    <span className="text-sm text-green-700 dark:text-green-300">API key saved successfully</span>
                  </div>
                )}
                {apiKeyState.error && (
                  <div className="flex items-center space-x-2 rounded-md border border-red-200 bg-red-50 p-3 dark:border-red-800 dark:bg-red-900/20">
                    <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400" />
                    <span className="text-sm text-red-700 dark:text-red-300">{apiKeyState.error}</span>
                  </div>
                )}
                {testResult && (
                  <div
                    className={`flex items-center space-x-2 rounded-md p-3 ${
                      testResult.success
                        ? 'border border-green-200 bg-green-50 dark:border-green-800 dark:bg-green-900/20'
                        : 'border border-red-200 bg-red-50 dark:border-red-800 dark:bg-red-900/20'
                    }`}
                  >
                    {testResult.success ? (
                      <Check className="h-5 w-5 text-green-600 dark:text-green-400" />
                    ) : (
                      <X className="h-5 w-5 text-red-600 dark:text-red-400" />
                    )}
                    <span className={`text-sm ${testResult.success ? 'text-green-700 dark:text-green-300' : 'text-red-700 dark:text-red-300'}`}>
                      {testResult.message}
                    </span>
                  </div>
                )}
              </OverviewRow>

              <OverviewRow
                icon={<Plug className="h-4 w-4" />}
                title="GitHub connection"
                description="Connect GitHub to enable project repository integrations."
                statusLabel={showGithubConnectionDetails ? 'Open' : 'Ready'}
                statusVariant="secondary"
                actions={
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setShowGithubConnectionDetails((prev) => !prev)}
                  >
                    {showGithubConnectionDetails ? 'Hide' : 'Manage'}
                  </Button>
                }
              >
                {showGithubConnectionDetails ? <GitHubConnectionSection /> : null}
              </OverviewRow>
            </div>
          </OverviewSection>

          {/* Connections Section (n8n integrations) — US-020 */}
          <section id="connections-section" className="bg-card rounded-lg shadow-sm border border-border p-4 sm:p-6 scroll-mt-20">
            <div className="mb-4">
              <h2 className="text-base sm:text-lg font-semibold text-foreground">Service Connections</h2>
              <p className="text-sm text-muted-foreground mt-1">
                Connect your accounts so your AI assistant can manage email, calendar, social media, and more.
              </p>
            </div>
            <ConnectionsSection />
          </section>

          {/* Profile Settings */}
          <Card id="profile" className="bg-card border-border scroll-mt-20">
            <CardHeader>
              <CardTitle className="text-foreground">Profile Information</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
            
              {/* Profile Status Messages */}
              {profileState.success && (
                <div className="p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-md flex items-center">
                  <Check className="h-5 w-5 text-green-600 dark:text-green-400 mr-2" />
                  <span className="text-sm text-green-800 dark:text-green-200">Profile updated successfully!</span>
                </div>
              )}
              
              {profileState.error && (
                <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-md flex items-center">
                  <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400 mr-2" />
                  <span className="text-sm text-red-800 dark:text-red-200">{profileState.error}</span>
                </div>
              )}

              <form onSubmit={handleProfileSubmit} className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="firstName">First Name</Label>
                    <Input 
                      id="firstName"
                      type="text" 
                      value={profileData.firstName}
                      onChange={(e) => setProfileData(prev => ({ ...prev, firstName: e.target.value }))}
                      placeholder="Your first name"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="lastName">Last Name</Label>
                    <Input 
                      id="lastName"
                      type="text" 
                      value={profileData.lastName}
                      onChange={(e) => setProfileData(prev => ({ ...prev, lastName: e.target.value }))}
                      placeholder="Your last name"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input 
                    id="email"
                    type="email" 
                    value={profileData.email}
                    onChange={(e) => setProfileData(prev => ({ ...prev, email: e.target.value }))}
                    placeholder="your@email.com"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="bio">Bio</Label>
                  <textarea 
                    id="bio"
                    rows={3} 
                    value={profileData.bio}
                    onChange={(e) => setProfileData(prev => ({ ...prev, bio: e.target.value }))}
                    className="w-full px-3 py-2 border border-input bg-background rounded-md text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#586e75] dark:text-[#fdf6e3] dark:border-[#657b83]"
                    placeholder="Tell us about yourself..."
                  />
                </div>
                <Button 
                  type="submit" 
                  disabled={profileState.loading}
                  className="w-full md:w-auto"
                >
                  {profileState.loading ? 'Saving...' : 'Save Changes'}
                </Button>
              </form>
            </CardContent>
          </Card>


          {/* Voice & Interaction Settings removed - therapy code removed */}

          {/* Notification Settings */}
          <div id="notifications" className="bg-card rounded-lg shadow-sm border border-border p-4 sm:p-6 scroll-mt-20">
            <h3 className="text-base sm:text-lg font-semibold text-foreground mb-4">Notification Preferences</h3>
            
            {/* Notification Status Messages */}
            {notificationState.success && (
              <div className="mb-4 p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-md flex items-center">
                <Check className="h-5 w-5 text-green-600 dark:text-green-400 mr-2" />
                <span className="text-sm text-green-800 dark:text-green-200">Notification preferences updated successfully!</span>
              </div>
            )}

            {notificationState.error && (
              <div className="mb-4 p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-md flex items-center">
                <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400 mr-2" />
                <span className="text-sm text-red-800 dark:text-red-200">{notificationState.error}</span>
              </div>
            )}

            {notifications.loading && (
              <div className="mb-4 p-3 bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-md">
                <span className="text-sm text-blue-800 dark:text-blue-200">Loading notification preferences...</span>
              </div>
            )}

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-medium text-foreground">Email Notifications</h4>
                  <p className="text-sm text-muted-foreground">Receive notifications via email</p>
                </div>
                <label className={`relative inline-flex items-center ${notifications.loading || notificationState.loading ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}>
                  <input 
                    type="checkbox" 
                    className="sr-only peer" 
                    checked={notifications.email}
                    disabled={notifications.loading || notificationState.loading}
                    onChange={(e) => handleNotificationToggle('email', e.target.checked)}
                  />
                  <div className="w-11 h-6 bg-secondary dark:bg-[#657b83] peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 dark:peer-focus:ring-indigo-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-card after:border-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600 peer-disabled:opacity-50"></div>
                </label>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-medium text-foreground">Push Notifications</h4>
                  <p className="text-sm text-muted-foreground">
                    Receive push notifications in your browser
                    {!isSupported && <span className="text-red-500 ml-1">(Not supported in this browser)</span>}
                    {isSupported && permission === 'denied' && <span className="text-orange-500 ml-1">(Permission denied)</span>}
                  </p>
                </div>
                <label className={`relative inline-flex items-center ${notifications.loading || notificationState.loading || !isSupported ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}>
                  <input 
                    type="checkbox" 
                    className="sr-only peer" 
                    checked={notifications.push}
                    disabled={notifications.loading || notificationState.loading || !isSupported}
                    onChange={(e) => handleNotificationToggle('push', e.target.checked)}
                  />
                  <div className="w-11 h-6 bg-secondary dark:bg-[#657b83] peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 dark:peer-focus:ring-indigo-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-card after:border-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600 peer-disabled:opacity-50"></div>
                </label>
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-medium text-foreground">SMS Notifications</h4>
                  <p className="text-sm text-muted-foreground">Receive text message notifications (Coming soon)</p>
                </div>
                <label className={`relative inline-flex items-center ${notifications.loading || notificationState.loading ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}>
                  <input 
                    type="checkbox" 
                    className="sr-only peer" 
                    checked={notifications.sms}
                    disabled={notifications.loading || notificationState.loading}
                    onChange={(e) => handleNotificationToggle('sms', e.target.checked)}
                  />
                  <div className="w-11 h-6 bg-secondary dark:bg-[#657b83] peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 dark:peer-focus:ring-indigo-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-card after:border-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600 peer-disabled:opacity-50"></div>
                </label>
              </div>

              {/* Test Notification Button */}
              {notifications.push && isSupported && permission === 'granted' && (
                <div className="pt-4 border-t border-border">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-medium text-foreground">Test Notifications</h4>
                      <p className="text-sm text-muted-foreground">Send a test notification to verify everything is working</p>
                    </div>
                    <button
                      onClick={handleTestNotification}
                      disabled={notifications.loading || notificationState.loading}
                      className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-md hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {notificationState.loading ? 'Sending...' : 'Send Test'}
                    </button>
                  </div>
                </div>
              )}

              {/* US-048: Additional Notification Preferences */}
              <div className="mt-6 pt-6 border-t border-border">
                <h4 className="font-medium text-foreground mb-4">Notification Types</h4>
                <div className="space-y-4">
                  {/* Deadline Reminders */}
                  <div className="flex items-center justify-between">
                    <div>
                      <h5 className="font-medium text-foreground">Deadline Reminders</h5>
                      <p className="text-sm text-muted-foreground">
                        Get notified about upcoming action plan deadlines
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input 
                        type="checkbox" 
                        className="sr-only peer" 
                        checked={true}
                        onChange={(e) => {
                          // TODO: Store in user settings
                          console.log('Deadline reminders:', e.target.checked);
                        }}
                      />
                      <div className="w-11 h-6 bg-secondary dark:bg-[#657b83] peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 dark:peer-focus:ring-indigo-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-card after:border-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                    </label>
                  </div>

                  {/* Daily Check-in Reminder */}
                  <div className="flex items-center justify-between">
                    <div>
                      <h5 className="font-medium text-foreground">Daily Check-in Reminder</h5>
                      <p className="text-sm text-muted-foreground">
                        Daily reminder to check in on your progress
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input 
                        type="checkbox" 
                        className="sr-only peer" 
                        checked={false}
                        onChange={(e) => {
                          // TODO: Store in user settings
                          console.log('Daily check-in reminder:', e.target.checked);
                        }}
                      />
                      <div className="w-11 h-6 bg-secondary dark:bg-[#657b83] peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 dark:peer-focus:ring-indigo-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-card after:border-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                    </label>
                  </div>

                  {/* Encouragement Messages */}
                  <div className="flex items-center justify-between">
                    <div>
                      <h5 className="font-medium text-foreground">Encouragement Messages</h5>
                      <p className="text-sm text-muted-foreground">
                        Receive motivational messages to keep you on track
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input 
                        type="checkbox" 
                        className="sr-only peer" 
                        checked={true}
                        onChange={(e) => {
                          // TODO: Store in user settings
                          console.log('Encouragement messages:', e.target.checked);
                        }}
                      />
                      <div className="w-11 h-6 bg-secondary dark:bg-[#657b83] peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 dark:peer-focus:ring-indigo-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-card after:border-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                    </label>
                  </div>

                  {/* Streak Counter Notifications */}
                  <div className="flex items-center justify-between">
                    <div>
                      <h5 className="font-medium text-foreground">Streak Milestones</h5>
                      <p className="text-sm text-muted-foreground">
                        Celebrate consecutive days of progress
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input 
                        type="checkbox" 
                        className="sr-only peer" 
                        checked={true}
                        onChange={(e) => {
                          // TODO: Store in user settings
                          console.log('Streak notifications:', e.target.checked);
                        }}
                      />
                      <div className="w-11 h-6 bg-secondary dark:bg-[#657b83] peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 dark:peer-focus:ring-indigo-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-card after:border-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                    </label>
                  </div>

                  {/* Reassessment Interval */}
                  <div className="space-y-2 pt-2">
                    <Label htmlFor="reassessment-interval" className="text-foreground">
                      Re-assessment Reminder Interval
                    </Label>
                    <p className="text-sm text-muted-foreground mb-2">
                      How often should we remind you to re-assess your Life Wheel?
                    </p>
                    <Select defaultValue="90">
                      <SelectTrigger id="reassessment-interval" className="w-full sm:w-64">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="30">Every 30 days</SelectItem>
                        <SelectItem value="60">Every 60 days</SelectItem>
                        <SelectItem value="90">Every 90 days (Recommended)</SelectItem>
                        <SelectItem value="120">Every 120 days</SelectItem>
                        <SelectItem value="180">Every 180 days</SelectItem>
                        <SelectItem value="never">Never</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Security Settings */}
          <Card id="security" className="bg-card border-border scroll-mt-20">
            <CardHeader>
              <CardTitle className="text-foreground">Security</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
            
              {/* Password Status Messages */}
              {passwordState.success && (
                <div className="p-3 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-md flex items-center">
                  <Check className="h-5 w-5 text-green-600 dark:text-green-400 mr-2" />
                  <span className="text-sm text-green-800 dark:text-green-200">Password updated successfully!</span>
                </div>
              )}
              
              {passwordState.error && (
                <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-md flex items-center">
                  <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400 mr-2" />
                  <span className="text-sm text-red-800 dark:text-red-200">{passwordState.error}</span>
                </div>
              )}

              <div className="space-y-4">
                <div>
                  <h4 className="font-medium text-foreground mb-4">Change Password</h4>
                  <form onSubmit={handlePasswordSubmit} className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="currentPassword">Current Password</Label>
                      <Input 
                        id="currentPassword"
                        type="password" 
                        placeholder="Enter your current password" 
                        value={passwordData.currentPassword}
                        onChange={(e) => setPasswordData(prev => ({ ...prev, currentPassword: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="newPassword">New Password</Label>
                      <Input 
                        id="newPassword"
                        type="password" 
                        placeholder="Enter your new password" 
                        value={passwordData.newPassword}
                        onChange={(e) => setPasswordData(prev => ({ ...prev, newPassword: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="confirmPassword">Confirm New Password</Label>
                      <Input 
                        id="confirmPassword"
                        type="password" 
                        placeholder="Confirm your new password" 
                        value={passwordData.confirmPassword}
                        onChange={(e) => setPasswordData(prev => ({ ...prev, confirmPassword: e.target.value }))}
                      />
                    </div>
                    <Button 
                      type="submit"
                      disabled={passwordState.loading || !passwordData.newPassword || !passwordData.confirmPassword}
                      className="w-full md:w-auto"
                    >
                      {passwordState.loading ? 'Updating...' : 'Update Password'}
                    </Button>
                  </form>
                </div>

                <div className="border-t border-border pt-4">
                  <TwoFactorAuth />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Accessibility Settings */}
          <Card id="accessibility" className="bg-card border-border scroll-mt-20">
            <CardHeader>
              <CardTitle className="text-foreground">Accessibility Settings</CardTitle>
              <CardDescription className="text-muted-foreground">Customize your experience for better accessibility and usability.</CardDescription>
            </CardHeader>
            <CardContent>
            {accessibilitySettings.loading ? (
              <div className="flex items-center justify-center py-8">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
              </div>
            ) : (
              <div className="space-y-6">
                {/* High Contrast */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <Contrast className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <h4 className="font-medium text-foreground">High Contrast Mode</h4>
                      <p className="text-sm text-muted-foreground">Increase contrast for better visibility</p>
                    </div>
                  </div>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <label className="relative inline-flex items-center cursor-pointer">
                    <input 
                      type="checkbox" 
                      className="sr-only peer" 
                      checked={accessibilitySettings.highContrast}
                      onChange={(e) => handleAccessibilityChange('highContrast', e.target.checked)}
                    />
                    <div className="w-11 h-6 bg-secondary dark:bg-[#657b83] peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 dark:peer-focus:ring-indigo-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-card after:border-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                  </label>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Makes text and UI elements easier to see for people with low vision</p>
                    </TooltipContent>
                  </Tooltip>
                </div>

                {/* Font Size */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <Type className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <h4 className="font-medium text-foreground">Font Size</h4>
                      <p className="text-sm text-muted-foreground">Adjust text size for better readability</p>
                    </div>
                  </div>
                  <Select 
                    value={accessibilitySettings.fontSize}
                    onValueChange={(value) => handleAccessibilityChange('fontSize', value)}
                  >
                    <SelectTrigger className="w-32">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="small">Small</SelectItem>
                      <SelectItem value="medium">Medium</SelectItem>
                      <SelectItem value="large">Large</SelectItem>
                      <SelectItem value="xlarge">Extra Large</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {/* Reduced Motion */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <MousePointer className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <h4 className="font-medium text-foreground">Reduced Motion</h4>
                      <p className="text-sm text-muted-foreground">Minimize animations and motion effects</p>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input 
                      type="checkbox" 
                      className="sr-only peer" 
                      checked={accessibilitySettings.reducedMotion}
                      onChange={(e) => handleAccessibilityChange('reducedMotion', e.target.checked)}
                    />
                    <div className="w-11 h-6 bg-secondary dark:bg-[#657b83] peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 dark:peer-focus:ring-indigo-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-card after:border-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                  </label>
                </div>

                {/* Keyboard Navigation */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <Settings className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <h4 className="font-medium text-foreground">Enhanced Keyboard Navigation</h4>
                      <p className="text-sm text-muted-foreground">Show focus indicators and enable keyboard shortcuts</p>
                    </div>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input 
                      type="checkbox" 
                      className="sr-only peer" 
                      checked={accessibilitySettings.keyboardNavigation}
                      onChange={(e) => handleAccessibilityChange('keyboardNavigation', e.target.checked)}
                    />
                    <div className="w-11 h-6 bg-secondary dark:bg-[#657b83] peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 dark:peer-focus:ring-indigo-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-card after:border-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                  </label>
                </div>

                {/* Screen Reader Mode */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <Eye className="h-5 w-5 text-muted-foreground" />
                    <div>
                      <h4 className="font-medium text-foreground">Screen Reader Optimization</h4>
                      <p className="text-sm text-muted-foreground">Optimize interface for screen readers</p>
                    </div>
                  </div>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <label className="relative inline-flex items-center cursor-pointer">
                    <input 
                      type="checkbox" 
                      className="sr-only peer" 
                      checked={accessibilitySettings.screenReaderMode}
                      onChange={(e) => handleAccessibilityChange('screenReaderMode', e.target.checked)}
                    />
                    <div className="w-11 h-6 bg-secondary dark:bg-[#657b83] peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 dark:peer-focus:ring-indigo-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-card after:border-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                  </label>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Adds ARIA labels and improves keyboard navigation for screen reader users</p>
                    </TooltipContent>
                  </Tooltip>
                </div>
              </div>
            )}
            </CardContent>
          </Card>

          {/* Privacy & Data Settings */}
          <Card id="privacy" className="bg-card border-border scroll-mt-20">
            <CardHeader>
              <CardTitle className="text-foreground">Privacy & Data Settings</CardTitle>
              <CardDescription className="text-muted-foreground">Manage your privacy preferences and data according to GDPR requirements.</CardDescription>
            </CardHeader>
            <CardContent>
            {gdprSettings.loading ? (
              <div className="flex items-center justify-center py-8">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Cookie Consent Management */}
                <div className="border-b border-border pb-4">
                  <h4 className="font-medium text-foreground mb-3 flex items-center">
                    <Cookie className="h-5 w-5 text-muted-foreground mr-2" />
                    Cookie Preferences
                  </h4>
                  
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium text-foreground">Essential Cookies</p>
                        <p className="text-sm text-muted-foreground">Required for basic site functionality</p>
                      </div>
                      <span className="text-sm text-muted-foreground">Always Active</span>
                    </div>
                    
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium text-foreground">Functional Cookies</p>
                        <p className="text-sm text-muted-foreground">Enable enhanced features and functionality</p>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input 
                          type="checkbox" 
                          className="sr-only peer" 
                          checked={gdprSettings.functionalConsent}
                          onChange={(e) => handleGDPRConsentChange('functional', e.target.checked)}
                        />
                        <div className="w-11 h-6 bg-secondary dark:bg-[#657b83] peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 dark:peer-focus:ring-indigo-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-card after:border-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                      </label>
                    </div>
                    
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium text-foreground">Analytics Cookies</p>
                        <p className="text-sm text-muted-foreground">Help us understand how you use our site</p>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input 
                          type="checkbox" 
                          className="sr-only peer" 
                          checked={gdprSettings.analyticsConsent}
                          onChange={(e) => handleGDPRConsentChange('analytics', e.target.checked)}
                        />
                        <div className="w-11 h-6 bg-secondary dark:bg-[#657b83] peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 dark:peer-focus:ring-indigo-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-card after:border-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                      </label>
                    </div>
                    
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium text-foreground">Marketing Cookies</p>
                        <p className="text-sm text-muted-foreground">Used for personalized advertising</p>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input 
                          type="checkbox" 
                          className="sr-only peer" 
                          checked={gdprSettings.marketingConsent}
                          onChange={(e) => handleGDPRConsentChange('marketing', e.target.checked)}
                        />
                        <div className="w-11 h-6 bg-secondary dark:bg-[#657b83] peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 dark:peer-focus:ring-indigo-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-card after:border-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                      </label>
                    </div>
                  </div>
                </div>

                {/* Data Rights */}
                <div className="border-b border-border pb-4">
                  <h4 className="font-medium text-foreground mb-3">Your Data Rights</h4>
                  <p className="text-sm text-muted-foreground mb-4">
                    Under GDPR, you have the right to access, correct, or delete your personal data.
                  </p>
                  
                  <div className="grid sm:grid-cols-2 gap-4">
                    <button
                      onClick={handleDataExport}
                      className="flex items-center justify-center space-x-2 px-4 py-2 border border-border dark:border-[#657b83] rounded-lg hover:bg-secondary/20 dark:hover:bg-[#586e75] transition-colors"
                    >
                      <Download className="h-4 w-4" />
                      <span>Export My Data</span>
                    </button>
                    
                    <button
                      onClick={handleDataDeletion}
                      className="flex items-center justify-center space-x-2 px-4 py-2 border border-red-300 dark:border-red-600 text-red-600 dark:text-red-400 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                    >
                      <Trash2 className="h-4 w-4" />
                      <span>Delete My Data</span>
                    </button>
                  </div>
                </div>

                {/* Privacy Information */}
                <div>
                  <h4 className="font-medium text-foreground mb-3">Privacy Information</h4>
                  <div className="space-y-2 text-sm text-muted-foreground">
                    <p>• We process your data based on your consent and legitimate interests</p>
                    <p>• Your data is stored securely and only shared with necessary service providers</p>
                    <p>• You can withdraw consent at any time</p>
                    <p>• Data is retained according to legal requirements and your preferences</p>
                  </div>
                  <div className="mt-4">
                    <a 
                      href="/privacy" 
                      className="text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 text-sm font-medium"
                    >
                      Read Full Privacy Policy →
                    </a>
                  </div>
                </div>
              </div>
            )}
            </CardContent>
          </Card>

          {/* Preferences */}
          <Card id="preferences" className="bg-card border-border scroll-mt-20">
            <CardHeader>
              <CardTitle className="text-foreground">Preferences</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  {isDarkMode ? <Moon className="h-5 w-5 text-muted-foreground" /> : <Sun className="h-5 w-5 text-muted-foreground" />}
                  <div>
                    <h4 className="font-medium text-foreground">Dark Mode</h4>
                    <p className="text-sm text-muted-foreground">Switch to {isDarkMode ? 'light' : 'dark'} theme</p>
                  </div>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input 
                    type="checkbox" 
                    className="sr-only peer" 
                    checked={isDarkMode}
                    onChange={toggleDarkMode}
                  />
                  <div className="w-11 h-6 bg-secondary dark:bg-[#657b83] peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-indigo-300 dark:peer-focus:ring-indigo-800 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-card after:border-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                </label>
              </div>

              <div>
                <Label htmlFor="language">Language</Label>
                <Select defaultValue="english">
                  <SelectTrigger id="language">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="english">English</SelectItem>
                    <SelectItem value="spanish">Spanish</SelectItem>
                    <SelectItem value="french">French</SelectItem>
                    <SelectItem value="german">German</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="timezone">Timezone</Label>
                <Select defaultValue="et">
                  <SelectTrigger id="timezone">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pt">Pacific Time (PT)</SelectItem>
                    <SelectItem value="mt">Mountain Time (MT)</SelectItem>
                    <SelectItem value="ct">Central Time (CT)</SelectItem>
                    <SelectItem value="et">Eastern Time (ET)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            </CardContent>
          </Card>

          {/* Color Theme Section */}
          <Card id="theme" className="bg-card border-border scroll-mt-20">
            <CardHeader>
              <CardTitle className="text-foreground">Color Theme</CardTitle>
              <CardDescription className="text-muted-foreground">
                Choose your preferred color scheme. All themes are optimized for accessibility and readability.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {Object.values(themes).map((themeOption) => (
                  <ThemePreviewCard
                    key={themeOption.id}
                    theme={themeOption}
                    isSelected={theme === themeOption.id}
                    onSelect={() => setTheme(themeOption.id)}
                  />
                ))}
              </div>
              <div className="mt-6 p-4 bg-secondary/20 rounded-lg border border-border">
                <p className="text-sm text-muted-foreground">
                  <strong className="text-foreground">Tip:</strong> You can also quickly switch themes using the theme menu in the header (sun/moon icon).
                  Your theme preference is automatically saved and will persist across sessions.
                </p>
              </div>

              {/* Glass Effects Settings */}
              <div className="mt-8 pt-6 border-t border-border">
                <h3 className="font-semibold text-foreground mb-4 flex items-center">
                  <span className="inline-block w-3 h-3 rounded-full bg-gradient-to-br from-white/40 to-white/10 border border-white/20 mr-2"></span>
                  Glass Effects
                  <span className="ml-2 px-2 py-0.5 text-xs font-medium bg-primary/10 text-primary rounded-full">
                    New
                  </span>
                </h3>
                <p className="text-sm text-muted-foreground mb-4">
                  Enable modern frosted glass UI effects inspired by Apple&apos;s Liquid Glass design. 
                  Glass effects work with any color theme.
                </p>
                
                <div className="space-y-4">
                  {/* Glass Enable Toggle */}
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-medium text-foreground">Enable Glass Effects</h4>
                      <p className="text-sm text-muted-foreground">Add frosted glass blur and glow to UI elements</p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input 
                        type="checkbox" 
                        className="sr-only peer" 
                        checked={glassEnabled}
                        onChange={(e) => setGlassEnabled(e.target.checked)}
                      />
                      <div className="w-11 h-6 bg-secondary dark:bg-[#657b83] peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-primary/30 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-card after:border-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                    </label>
                  </div>

                  {/* Glass Intensity Slider (only show when glass is enabled) */}
                  {glassEnabled && (
                    <div className="pl-4 border-l-2 border-border ml-2 space-y-3">
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <h4 className="font-medium text-foreground">Glass Intensity</h4>
                          <span className="text-sm font-medium text-primary">{(glassIntensity * 100).toFixed(0)}%</span>
                        </div>
                        <p className="text-sm text-muted-foreground mb-3">Adjust how strong the glass effect appears</p>
                        <div className="flex items-center gap-3">
                          <span className="text-xs text-muted-foreground">Subtle</span>
                          <input
                            type="range"
                            min="0.5"
                            max="2"
                            step="0.1"
                            value={glassIntensity}
                            onChange={(e) => setGlassIntensity(parseFloat(e.target.value))}
                            className="flex-1 h-2 bg-secondary rounded-lg appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-primary [&::-webkit-slider-thumb]:cursor-pointer [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-primary [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:cursor-pointer"
                          />
                          <span className="text-xs text-muted-foreground">Strong</span>
                        </div>
                        <div className="flex justify-between text-xs text-muted-foreground mt-1">
                          <span>50%</span>
                          <span>100%</span>
                          <span>200%</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Auto-disable on Mobile Toggle (only show when glass is enabled) */}
                  {glassEnabled && (
                    <div className="flex items-center justify-between pl-4 border-l-2 border-border ml-2">
                      <div>
                        <h4 className="font-medium text-foreground">Auto-disable on Mobile</h4>
                        <p className="text-sm text-muted-foreground">Save battery life on phones (disables blur effects)</p>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          className="sr-only peer"
                          checked={glassAutoDisableMobile}
                          onChange={(e) => setGlassAutoDisableMobile(e.target.checked)}
                        />
                        <div className="w-11 h-6 bg-secondary dark:bg-[#657b83] peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-primary/30 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-card after:border-border after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
                      </label>
                    </div>
                  )}

                  {/* Glass Preview */}
                  {glassEnabled && (
                    <div className="mt-4 p-4 rounded-xl glass-full">
                      <p className="text-sm font-medium text-foreground">✨ Glass Preview</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        This card is using the glass effect with your current theme colors.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Labs Section */}
          <Card id="labs" className="bg-card border-border scroll-mt-20">
            <CardHeader>
              <CardTitle className="flex items-center text-foreground">
                <Beaker className="h-5 w-5 text-indigo-600 dark:text-indigo-400 mr-2" />
                Labs
                <span className="ml-2 px-2 py-1 text-xs font-medium bg-indigo-100 text-indigo-800 dark:bg-indigo-900/20 dark:text-indigo-400 rounded-full">
                  Experimental
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent>
            <p className="text-sm text-muted-foreground mb-6">
              Compare all treatment versions for testing and migration purposes. V4 is the current production version.
            </p>
            
            <div className="space-y-6">
              {/* V2 Treatment Demo */}
              <div className="border border-border rounded-lg p-4">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center space-x-2">
                    <h4 className="text-md font-medium text-foreground">V2 Treatment</h4>
                    <span className="px-2 py-1 text-xs font-medium bg-blue-100 text-blue-800 dark:bg-blue-900/20 dark:text-blue-400 rounded-full">
                      Legacy
                    </span>
                  </div>
                  <button
                    onClick={() => handleLabsToggle('v2TreatmentDemo')}
                    aria-label={`${labsToggles.v2TreatmentDemo ? 'Disable' : 'Enable'} V2 Treatment Demo`}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 ${
                      labsToggles.v2TreatmentDemo
                        ? 'bg-indigo-600'
                        : 'bg-secondary dark:bg-[#586e75]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-card transition-transform ${
                        labsToggles.v2TreatmentDemo ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
                {labsToggles.v2TreatmentDemo && (
                  <div className="bg-secondary/20 rounded-lg p-4">
                    <div className="flex items-center space-x-2 mb-2">
                      <Brain className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                      <h5 className="font-medium text-foreground">V2 Treatment System (Text-Only)</h5>
                    </div>
                    <p className="text-sm text-muted-foreground mb-3">
                      Original monolithic treatment system. Text-only with perfect therapy practice parity.
                    </p>
                    <div className="space-y-2 text-sm text-muted-foreground mb-4">
                      <div className="flex items-center space-x-2">
                        <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
                        <span>Text-only interface</span>
                      </div>
                      <div className="flex items-center space-x-2">
                        <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
                        <span>Monolithic codebase</span>
                      </div>
                      <div className="flex items-center space-x-2">
                        <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
                        <span>Perfect therapy parity</span>
                      </div>
                      <div className="flex items-center space-x-2">
                        <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
                        <span>95% scripted responses</span>
                      </div>
                    </div>
                    <div className="flex space-x-3">
                      {/* Treatment V2 removed - placeholder for future MyVA features */}
                      <div className="flex-1 px-4 py-2 bg-gray-300 dark:bg-gray-600 text-gray-600 dark:text-gray-400 text-center rounded-lg cursor-not-allowed font-medium text-sm">
                        V2 Removed
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* V3 Treatment Demo */}
              <div className="border border-border rounded-lg p-4">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center space-x-2">
                    <h4 className="text-md font-medium text-foreground">V3 Treatment</h4>
                    <span className="px-2 py-1 text-xs font-medium bg-orange-100 text-orange-800 dark:bg-orange-900/20 dark:text-orange-400 rounded-full">
                      Testing
                    </span>
                  </div>
                  <button
                    onClick={() => handleLabsToggle('v3TreatmentDemo')}
                    aria-label={`${labsToggles.v3TreatmentDemo ? 'Disable' : 'Enable'} V3 Treatment Demo`}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 ${
                      labsToggles.v3TreatmentDemo
                        ? 'bg-indigo-600'
                        : 'bg-secondary dark:bg-[#586e75]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-card transition-transform ${
                        labsToggles.v3TreatmentDemo ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
                {labsToggles.v3TreatmentDemo && (
                  <div className="bg-secondary/20 rounded-lg p-4">
                    <div className="flex items-center space-x-2 mb-2">
                      <Brain className="h-5 w-5 text-orange-600 dark:text-orange-400" />
                      <h5 className="font-medium text-foreground">V3 Treatment System</h5>
                    </div>
                    <p className="text-sm text-muted-foreground mb-3">
                      Experimental version with mixed results. Some areas improved, others need work.
                    </p>
                    <div className="space-y-2 text-sm text-muted-foreground mb-4">
                      <div className="flex items-center space-x-2">
                        <div className="w-2 h-2 bg-orange-500 rounded-full"></div>
                        <span>Enhanced state machine architecture</span>
                      </div>
                      <div className="flex items-center space-x-2">
                        <div className="w-2 h-2 bg-orange-500 rounded-full"></div>
                        <span>Mixed therapy parity results</span>
                      </div>
                      <div className="flex items-center space-x-2">
                        <div className="w-2 h-2 bg-orange-500 rounded-full"></div>
                        <span>All 6 treatment modalities</span>
                      </div>
                    </div>
                    <div className="flex space-x-3">
                      {/* Treatment V3 removed - placeholder for future MyVA features */}
                      <div className="flex-1 px-4 py-2 bg-gray-300 dark:bg-gray-600 text-gray-600 dark:text-gray-400 text-center rounded-lg cursor-not-allowed font-medium text-sm">
                        V3 Removed
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* V4 Treatment Demo */}
              <div className="border border-border rounded-lg p-4">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center space-x-2">
                    <h4 className="text-md font-medium text-foreground">V4 Treatment</h4>
                    <span className="px-2 py-1 text-xs font-medium bg-green-100 text-green-800 dark:bg-green-900/20 dark:text-green-400 rounded-full">
                      Current Production
                    </span>
                  </div>
                  <button
                    onClick={() => handleLabsToggle('v4TreatmentDemo')}
                    aria-label={`${labsToggles.v4TreatmentDemo ? 'Disable' : 'Enable'} V4 Treatment Demo`}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 ${
                      labsToggles.v4TreatmentDemo
                        ? 'bg-indigo-600'
                        : 'bg-secondary dark:bg-[#586e75]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-card transition-transform ${
                        labsToggles.v4TreatmentDemo ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
                {labsToggles.v4TreatmentDemo && (
                  <div className="bg-secondary/20 rounded-lg p-4">
                    <div className="flex items-center space-x-2 mb-2">
                      <Brain className="h-5 w-5 text-green-600 dark:text-green-400" />
                      <h5 className="font-medium text-foreground">V4 Treatment System</h5>
                    </div>
                    <p className="text-sm text-muted-foreground mb-3">
                      Current production version. Modular architecture with voice support, pre-loaded audio, and mobile optimization.
                    </p>
                    <div className="space-y-2 text-sm text-muted-foreground mb-4">
                      <div className="flex items-center space-x-2">
                        <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                        <span>Modular architecture (each modality separate)</span>
                      </div>
                      <div className="flex items-center space-x-2">
                        <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                        <span>Voice support with pre-loaded audio</span>
                      </div>
                      <div className="flex items-center space-x-2">
                        <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                        <span>Mobile-optimized interface</span>
                      </div>
                      <div className="flex items-center space-x-2">
                        <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                        <span>All 6 treatment modalities available</span>
                      </div>
                    </div>
                    <div className="flex space-x-3">
                      {/* Treatment V4 removed - placeholder for future MyVA features */}
                      <div className="flex-1 px-4 py-2 bg-gray-300 dark:bg-gray-600 text-gray-600 dark:text-gray-400 text-center rounded-lg cursor-not-allowed font-medium text-sm">
                        V4 Removed
                      </div>
                    </div>
                  </div>
                )}
              </div>
              
              {/* Individual treatment modality demos - temporarily hidden for company review */}
              {/* 
              <RealityShiftingDemo />
              <BeliefShiftingDemo />
              <IdentityShiftingDemo />
              <BlockageShiftingDemo />
              <TraumaShiftingDemo />
              */}
            </div>
            </CardContent>
          </Card>

          {/* Accountability Partners */}
          <AccountabilityPartnersSection />

          {/* Danger Zone */}
          <Card className="bg-card border-red-200 dark:border-red-800">
            <CardHeader>
              <CardTitle className="text-red-900 dark:text-red-400">Danger Zone</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  Once you delete your account, there is no going back. Please be certain.
                </p>
                <Button 
                  onClick={handleDeleteAccount}
                  variant="destructive"
                  className="w-full md:w-auto"
                >
                  Delete Account
                </Button>
                <Button
                  onClick={handleDeleteMyVAConfiguration}
                  variant="destructive"
                  className="w-full md:w-auto"
                >
                  Delete MyVA Configuration
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
    </TooltipProvider>
  );
} 