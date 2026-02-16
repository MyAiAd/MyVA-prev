export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-4xl mx-auto p-6 md:p-12">
        <h1 className="text-4xl font-bold text-foreground mb-8">
          Privacy Policy
        </h1>
        
        <div className="prose prose-gray max-w-none">
          <p className="text-muted-foreground mb-6">
            <strong>Last Updated:</strong> February 15, 2026
          </p>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              What We Collect
            </h2>
            <p className="text-muted-foreground mb-4">
              MyVA is designed to help you make better decisions through the Life Wheel and build applications through our platform. We collect and process the following information:
            </p>
            <ul className="list-disc pl-6 space-y-2 text-muted-foreground">
              <li><strong>Account Information:</strong> Email address, display name, and authentication credentials</li>
              <li><strong>Life Wheel Data:</strong> Your wheels, categories, ratings, action plans, and notes</li>
              <li><strong>Project Data:</strong> Your projects, PRDs (Product Requirements Documents), build jobs, and agent conversations</li>
              <li><strong>Templates:</strong> Any templates you create or submit for public sharing</li>
              <li><strong>API Keys:</strong> Encrypted API keys you provide (stored securely in Supabase Vault)</li>
              <li><strong>Usage Data:</strong> Analytics about how you use MyVA (anonymized, no personal data)</li>
            </ul>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              How We Use Your Data
            </h2>
            <ul className="list-disc pl-6 space-y-2 text-muted-foreground">
              <li><strong>To Provide Services:</strong> Your wheels, ratings, and projects are stored to provide the MyVA service</li>
              <li><strong>To Process Builds:</strong> Your PRDs and API keys are used to build applications via Ralphy</li>
              <li><strong>To Enable Voice Features:</strong> Audio is transcribed via Whisper and immediately discarded</li>
              <li><strong>To Enable AI Features:</strong> Your prompts are sent to OpenRouter (via your API key) for brainstorming and assistance</li>
              <li><strong>To Improve MyVA:</strong> Anonymized usage analytics help us improve the platform</li>
            </ul>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              Third-Party Processors
            </h2>
            <p className="text-muted-foreground mb-4">
              MyVA uses the following third-party services:
            </p>
            <ul className="list-disc pl-6 space-y-2 text-muted-foreground">
              <li><strong>Supabase:</strong> Database, authentication, and storage (hosted in your selected region)</li>
              <li><strong>OpenRouter:</strong> AI model access (only when you provide an API key)</li>
              <li><strong>Whisper:</strong> Voice transcription (self-hosted, audio not stored)</li>
              <li><strong>Kokoro:</strong> Text-to-speech (self-hosted, audio not stored)</li>
              <li><strong>Hetzner:</strong> Server hosting (EU-based)</li>
            </ul>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              Data Retention
            </h2>
            <p className="text-muted-foreground">
              Your data is retained as long as your account is active. You can delete specific wheels, action plans, projects, or your entire account at any time. When you delete your account, we provide a 7-day grace period during which you can cancel the deletion. After 7 days, all your data is permanently deleted.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              Your Rights (GDPR)
            </h2>
            <ul className="list-disc pl-6 space-y-2 text-muted-foreground">
              <li><strong>Right to Access:</strong> Download all your data as JSON (Settings → Data Management)</li>
              <li><strong>Right to Rectification:</strong> Edit any of your data directly in the app</li>
              <li><strong>Right to Erasure:</strong> Delete your account and all data (Settings → Data Management)</li>
              <li><strong>Right to Data Portability:</strong> Export your data in machine-readable format (JSON)</li>
              <li><strong>Right to Object:</strong> You can opt out of analytics (Settings → Privacy)</li>
            </ul>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              Security
            </h2>
            <p className="text-muted-foreground">
              We take security seriously. Your API keys are encrypted at rest in Supabase Vault. All data is transmitted over HTTPS. Row-Level Security (RLS) ensures you can only access your own data. We never share your data with third parties except as required to provide services (e.g., sending prompts to OpenRouter with your API key).
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              Cookies
            </h2>
            <p className="text-muted-foreground">
              MyVA uses essential cookies for authentication (session management). We use privacy-respecting analytics (Umami or Plausible) that do not require cookie consent under GDPR. You can disable analytics in Settings → Privacy.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              Changes to This Policy
            </h2>
            <p className="text-muted-foreground">
              We may update this policy from time to time. We'll notify you of significant changes via email or in-app notification.
            </p>
          </section>

          <section className="mb-8">
            <h2 className="text-2xl font-semibold text-foreground mb-4">
              Contact
            </h2>
            <p className="text-muted-foreground">
              Questions about this privacy policy? Contact us at privacy@myva.app
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
