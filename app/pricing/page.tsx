import React from 'react'
import Link from 'next/link'
import { Brain, Target, Check, ArrowRight, Star } from 'lucide-react'
import MobileAuthControl from '@/components/auth/MobileAuthControl'

export default function PricingPage() {
  return (
    <div className="min-h-screen">
      {/* Header */}
      <header className="bg-card/80 backdrop-blur-sm border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <Link href="/" className="flex items-center space-x-2">
              <Brain className="h-8 w-8 text-primary" />
              <span className="text-2xl font-bold text-foreground">MyVA</span>
            </Link>
            <nav className="hidden md:flex space-x-8">
              <Link href="/features" className="text-foreground hover:text-primary transition-colors">Features</Link>
              <Link href="/pricing" className="text-primary font-medium">Pricing</Link>
              <Link href="/about" className="text-foreground hover:text-primary transition-colors">About</Link>
              <Link href="/contact" className="text-foreground hover:text-primary transition-colors">Contact</Link>
            </nav>
            <div className="flex items-center">
              {/* Mobile: Compact auth control */}
              <div className="md:hidden">
                <MobileAuthControl />
              </div>
              {/* Desktop: Traditional buttons */}
              <div className="hidden md:flex space-x-4">
                <Link href="/auth" className="text-foreground hover:text-primary transition-colors">Sign In</Link>
                <Link href="/auth" className="bg-primary text-primary-foreground px-4 py-2 rounded-lg hover:bg-primary/90 transition-colors">
                  Get Started
                </Link>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="py-20 px-4 sm:px-6 lg:px-8 bg-secondary/10">
        <div className="max-w-7xl mx-auto text-center">
          <h1 className="text-5xl md:text-6xl font-bold text-foreground mb-6">
            Choose Your <span className="text-primary">Transformation</span> Level
          </h1>
          <p className="text-xl text-muted-foreground max-w-3xl mx-auto mb-8">
                            Start with Problem Shifting or unlock the complete MyVA experience. 
            All plans include a 14-day free trial with no credit card required.
          </p>
        </div>
      </section>

      {/* Pricing Plans */}
      <section className="py-20 bg-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid md:grid-cols-3 gap-8 max-w-6xl mx-auto">
            
            {/* Free Trial */}
            <div className="bg-card rounded-xl shadow-lg p-8 border border-border flex flex-col h-full">
              <div className="text-center mb-6">
                <div className="inline-flex items-center justify-center w-16 h-16 bg-secondary rounded-full mb-4">
                  <Star className="h-8 w-8 text-muted-foreground" />
                </div>
                <h3 className="text-2xl font-bold text-foreground mb-2">Free Trial</h3>
                <p className="text-muted-foreground">Perfect for exploring MyVA</p>
              </div>
              
              <div className="text-center mb-6">
                <div className="flex items-baseline justify-center">
                  <span className="text-4xl font-bold text-foreground">$0</span>
                  <span className="text-muted-foreground ml-2">/14 days</span>
                </div>
                <p className="text-sm text-muted-foreground mt-1">No credit card required</p>
              </div>
              
              <ul className="space-y-3 mb-8 flex-grow">
                <li className="flex items-start">
                  <Check className="h-5 w-5 text-accent mt-0.5 mr-3 flex-shrink-0" />
                  <span className="text-foreground">Access to core features</span>
                </li>
                <li className="flex items-start">
                  <Check className="h-5 w-5 text-accent mt-0.5 mr-3 flex-shrink-0" />
                  <span className="text-foreground">Basic progress tracking</span>
                </li>
                <li className="flex items-start">
                  <Check className="h-5 w-5 text-accent mt-0.5 mr-3 flex-shrink-0" />
                  <span className="text-foreground">Up to 3 coaching sessions</span>
                </li>
                <li className="flex items-start">
                  <Check className="h-5 w-5 text-accent mt-0.5 mr-3 flex-shrink-0" />
                  <span className="text-foreground">Community support</span>
                </li>
              </ul>
              
              <Link href="/auth" className="block w-full bg-secondary text-foreground text-center py-3 px-6 rounded-lg hover:bg-accent transition-colors font-semibold mt-auto">
                Start Free Trial
              </Link>
            </div>

            {/* Level 1 Plan */}
            <div className="bg-card rounded-xl shadow-lg p-8 border border-border flex flex-col h-full">
              <div className="text-center mb-6">
                <div className="inline-flex items-center justify-center w-16 h-16 bg-primary/10 rounded-full mb-4">
                  <Target className="h-8 w-8 text-primary" />
                </div>
                <h3 className="text-2xl font-bold text-foreground mb-2">Problem Shifting</h3>
                <p className="text-muted-foreground">Perfect for getting started with mindset transformation</p>
              </div>
              
              <div className="text-center mb-6">
                <div className="flex items-baseline justify-center">
                  <span className="text-4xl font-bold text-foreground">$29</span>
                  <span className="text-muted-foreground ml-2">/month</span>
                </div>
                <p className="text-sm text-muted-foreground mt-1">$299/year (save $49)</p>
              </div>
              
              <ul className="space-y-3 mb-8 flex-grow">
                <li className="flex items-start">
                  <Check className="h-5 w-5 text-accent mt-0.5 mr-3 flex-shrink-0" />
                  <span className="text-foreground">Core Problem Shifting methodology</span>
                </li>
                <li className="flex items-start">
                  <Check className="h-5 w-5 text-accent mt-0.5 mr-3 flex-shrink-0" />
                  <span className="text-foreground">Basic assessments and progress tracking</span>
                </li>
                <li className="flex items-start">
                  <Check className="h-5 w-5 text-accent mt-0.5 mr-3 flex-shrink-0" />
                  <span className="text-foreground">Up to 10 coaching sessions per month</span>
                </li>
                <li className="flex items-start">
                  <Check className="h-5 w-5 text-accent mt-0.5 mr-3 flex-shrink-0" />
                  <span className="text-foreground">Email support</span>
                </li>
                <li className="flex items-start">
                  <Check className="h-5 w-5 text-accent mt-0.5 mr-3 flex-shrink-0" />
                  <span className="text-foreground">Mobile app access</span>
                </li>
              </ul>
              
              <Link href="/auth" className="block w-full bg-primary text-primary-foreground text-center py-3 px-6 rounded-lg hover:bg-primary/90 transition-colors font-semibold mt-auto">
                Start Problem Shifting
              </Link>
            </div>

            {/* Level 2 Plan */}
            <div className="bg-card rounded-xl shadow-lg p-8 border-2 border-primary relative flex flex-col h-full">
              <div className="absolute -top-4 left-1/2 transform -translate-x-1/2">
                <span className="bg-primary text-primary-foreground px-4 py-2 rounded-full text-sm font-medium">
                  Most Popular
                </span>
              </div>
              
              <div className="text-center mb-6">
                <div className="inline-flex items-center justify-center w-16 h-16 bg-primary/10 rounded-full mb-4">
                  <Brain className="h-8 w-8 text-primary" />
                </div>
                <h3 className="text-2xl font-bold text-foreground mb-2">Complete MyVA</h3>
                <p className="text-muted-foreground">Full access to all methodologies and premium features</p>
              </div>
              
              <div className="text-center mb-6">
                <div className="flex items-baseline justify-center">
                  <span className="text-4xl font-bold text-foreground">$49</span>
                  <span className="text-muted-foreground ml-2">/month</span>
                </div>
                <p className="text-sm text-muted-foreground mt-1">$499/year (save $89)</p>
              </div>
              
              <ul className="space-y-3 mb-8 flex-grow">
                <li className="flex items-start">
                  <Check className="h-5 w-5 text-accent mt-0.5 mr-3 flex-shrink-0" />
                  <span className="text-foreground">Everything in Problem Shifting</span>
                </li>
                <li className="flex items-start">
                  <Check className="h-5 w-5 text-accent mt-0.5 mr-3 flex-shrink-0" />
                                      <span className="text-foreground">All 7 MyVA methodologies</span>
                </li>
                <li className="flex items-start">
                  <Check className="h-5 w-5 text-accent mt-0.5 mr-3 flex-shrink-0" />
                  <span className="text-foreground">Unlimited coaching sessions</span>
                </li>
                <li className="flex items-start">
                  <Check className="h-5 w-5 text-accent mt-0.5 mr-3 flex-shrink-0" />
                  <span className="text-foreground">Advanced analytics and reporting</span>
                </li>
                <li className="flex items-start">
                  <Check className="h-5 w-5 text-accent mt-0.5 mr-3 flex-shrink-0" />
                  <span className="text-foreground">Team management and collaboration</span>
                </li>
                <li className="flex items-start">
                  <Check className="h-5 w-5 text-accent mt-0.5 mr-3 flex-shrink-0" />
                  <span className="text-foreground">Priority support</span>
                </li>
              </ul>
              
              <Link href="/auth" className="block w-full bg-primary text-primary-foreground text-center py-3 px-6 rounded-lg hover:bg-primary/90 transition-colors font-semibold mt-auto">
                Start Complete Access
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-20 bg-primary">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <h2 className="text-3xl md:text-4xl font-bold text-primary-foreground mb-4">
            Ready to Start Your Transformation?
          </h2>
          <p className="text-xl text-primary-foreground/70 mb-8 max-w-2xl mx-auto">
            Join thousands of others who have already started their journey to personal growth and success.
          </p>
          <Link href="/auth" className="inline-flex items-center bg-card text-primary px-8 py-4 rounded-lg hover:bg-secondary transition-colors text-lg font-semibold">
            Start Your Free Trial
            <ArrowRight className="ml-2 h-5 w-5" />
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-card border-t border-border text-foreground py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid md:grid-cols-4 gap-8">
            <div>
              <div className="flex items-center space-x-2 mb-4">
                <Brain className="h-6 w-6 text-primary" />
                <span className="text-xl font-bold">MyVA</span>
              </div>
              <p className="text-muted-foreground">
                AI-powered mindset transformation for personal growth and success.
              </p>
            </div>
            
            <div>
              <h3 className="text-lg font-semibold mb-4">Product</h3>
              <ul className="space-y-2 text-muted-foreground">
                <li><Link href="/features" className="hover:text-foreground transition-colors">Features</Link></li>
                <li><Link href="/pricing" className="hover:text-foreground transition-colors">Pricing</Link></li>
                <li><a href="#" className="hover:text-foreground transition-colors">API</a></li>
              </ul>
            </div>
            
            <div>
              <h3 className="text-lg font-semibold mb-4">Company</h3>
              <ul className="space-y-2 text-muted-foreground">
                <li><Link href="/about" className="hover:text-foreground transition-colors">About</Link></li>
                <li><a href="#" className="hover:text-foreground transition-colors">Blog</a></li>
                <li><a href="#" className="hover:text-foreground transition-colors">Careers</a></li>
              </ul>
            </div>
            
            <div>
              <h3 className="text-lg font-semibold mb-4">Support</h3>
              <ul className="space-y-2 text-muted-foreground">
                <li><a href="#" className="hover:text-foreground transition-colors">Help Center</a></li>
                <li><Link href="/contact" className="hover:text-foreground transition-colors">Contact</Link></li>
                <li><a href="#" className="hover:text-foreground transition-colors">Privacy</a></li>
              </ul>
            </div>
          </div>
          
          <div className="border-t border-border pt-8 mt-8 text-center text-muted-foreground">
                          <p>&copy; 2024 MyVA. All rights reserved.</p>
          </div>
        </div>
      </footer>
    </div>
  )
} 