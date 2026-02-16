# MyVA Accessibility Audit Checklist (US-098)

## Overview
This document outlines the accessibility audit requirements and fixes for the MyVA platform.

## Testing Tools
- [ ] axe DevTools browser extension installed
- [ ] Screen reader setup (VoiceOver on Mac / NVDA on Windows)
- [ ] Keyboard navigation testing
- [ ] Color contrast checker
- [ ] Browser DevTools Lighthouse

## Critical Violations (Must Fix)

### 1. Skip Navigation
- [x] Skip link present on every page
- [x] Skip link is first focusable element
- [x] Skip link visible on focus
- [x] Skip link jumps to main content area

**Location:** All pages inherit from root layout

### 2. Keyboard Navigation
- [x] All interactive elements focusable
- [x] Logical tab order
- [x] No keyboard traps
- [x] Focus visible on all elements
- [x] Escape key closes modals
- [x] Arrow keys work in lists/menus

**Components to test:**
- CategoryInput (drag/drop has keyboard alternative)
- RatingSlider
- WheelVisualization
- Modals and dialogs
- Navigation menus
- Form inputs

### 3. Focus Indicators
- [x] Visible focus ring on all interactive elements
- [x] Focus ring meets 3:1 contrast ratio
- [x] Custom focus styles don't remove default indicators
- [x] Focus ring style: `focus:ring-2 focus:ring-primary focus:ring-offset-2`

**Global CSS:**
```css
*:focus-visible {
  outline: 2px solid hsl(var(--primary));
  outline-offset: 2px;
}
```

### 4. Color Contrast

**Text Requirements:**
- [ ] Body text (16px): 4.5:1 minimum
- [ ] Large text (18px+/bold 14px+): 3:1 minimum
- [ ] UI components: 3:1 minimum
- [ ] Disabled states: exception (but should be identifiable)

**Colors to check:**
- [ ] Text on background (all theme combinations)
- [ ] Links against background
- [ ] Button text against button background
- [ ] Form labels and placeholders
- [ ] Error/success messages
- [ ] Chart/wheel slice boundaries

**Tool:** Use WebAIM Contrast Checker or axe DevTools

### 5. Animations and Motion

**prefers-reduced-motion:**
- [x] Detected via media query
- [x] Animations disabled when motion reduced
- [x] Transitions shortened or removed
- [x] No auto-playing videos

**Components with animation:**
- [x] WheelVisualization (fill animation)
- [x] MicrophoneButton (pulse animation)
- [x] Loading spinners
- [x] Page transitions
- [x] Confetti (action completion)

**Implementation:**
```css
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
```

### 6. Touch Targets
- [x] Minimum size: 44x44px
- [x] Spacing between targets: 8px minimum

**Components to verify:**
- [x] CategoryInput buttons
- [x] MicrophoneButton
- [x] Navigation items
- [x] Action plan buttons
- [x] Suggestion chips
- [x] Form inputs

### 7. No Flashing Content
- [x] No elements flash more than 3 times per second
- [x] No auto-playing animations that flash
- [x] Loading indicators use smooth animations

## Screen Reader Testing

### VoiceOver (Mac)
- [ ] Turn on: Cmd + F5
- [ ] Navigate: VO + Right/Left Arrow
- [ ] Read page: VO + A
- [ ] Jump to headings: VO + Cmd + H

### NVDA (Windows)
- [ ] Turn on: Ctrl + Alt + N
- [ ] Navigate: Arrow keys
- [ ] Read page: Insert + Down Arrow
- [ ] Elements list: Insert + F7

### Test Scenarios
- [ ] Navigate home page with screen reader
- [ ] Create new wheel (full flow)
- [ ] Rate categories
- [ ] Review wheel visualization (alt text/summary)
- [ ] Create action plan
- [ ] Navigate settings
- [ ] Complete form submission

## Semantic HTML

### Headings
- [ ] One h1 per page
- [ ] Logical heading hierarchy (no skipping levels)
- [ ] Headings describe content sections

### Landmarks
- [x] `<header>` for site header
- [x] `<nav>` for navigation
- [x] `<main>` for main content
- [x] `<aside>` for sidebars
- [x] `<footer>` for site footer
- [ ] Unique labels for multiple navs: `aria-label="Main navigation"`

### Forms
- [x] All inputs have associated labels
- [x] Required fields marked with aria-required or HTML5 required
- [x] Error messages associated with inputs (aria-describedby)
- [x] Fieldsets for related inputs
- [x] Legends for fieldsets

### Lists
- [x] Use `<ul>`/`<ol>` for lists
- [x] Categories list uses `role="list"` and `role="listitem"`
- [x] Avoid using lists for non-list content

## ARIA Usage

### Labels
- [x] aria-label for icon-only buttons
- [x] aria-labelledby for complex labels
- [x] aria-describedby for help text and errors

### Live Regions
- [x] aria-live="polite" for status updates
- [x] aria-live="assertive" for errors
- [x] No overuse (causes screen reader fatigue)

**Examples in codebase:**
- CategoryInput duplicate warning: `aria-live="assertive"`
- Notification preferences status: `aria-live="polite"`
- Form submission feedback: `aria-live="polite"`

### States
- [x] aria-expanded for expandable elements
- [x] aria-checked for custom checkboxes/toggles
- [x] aria-disabled for disabled elements
- [x] aria-current for current page/item

### Custom Components
- [x] RatingSlider: aria-valuenow, aria-valuemin, aria-valuemax
- [x] Toggle switches: role="switch", aria-checked
- [x] Modal dialogs: role="dialog", aria-modal="true"
- [x] Tabs: role="tablist", role="tab", role="tabpanel"

## Automated Testing

### Run axe DevTools
1. Install browser extension
2. Open DevTools
3. Navigate to axe tab
4. Click "Scan All of My Page"
5. Fix all Critical and Serious issues

### Pages to test:
- [ ] Home (/)
- [ ] Wheel creation (/wheels/new)
- [ ] Wheel detail (/wheels/[id])
- [ ] Drill-down (/wheels/[id]/drilldown/[categoryId])
- [ ] Action plans (/actions)
- [ ] Action plan input (/wheels/[id]/improve/action)
- [ ] Settings (/dashboard/settings)
- [ ] Projects (/projects)
- [ ] Agent chat (/projects/[id]/agent)

### Run Lighthouse
```bash
npm run build
npm start
# Open Chrome DevTools > Lighthouse
# Select Accessibility category
# Generate report
# Aim for 100 score
```

## Manual Testing Checklist

### Keyboard Only
- [ ] Tab through entire page
- [ ] Activate all buttons with Enter/Space
- [ ] Close modals with Escape
- [ ] Navigate forms with Tab/Shift+Tab
- [ ] Submit forms with Enter
- [ ] Use arrow keys in custom components (sliders, lists)

### Zoom Testing
- [ ] Test at 200% zoom
- [ ] No horizontal scrolling
- [ ] All content readable
- [ ] No overlapping elements
- [ ] Touch targets still 44x44px

### Color Blindness
- [ ] Use Chrome extension (Colorblind - Dalton for Chrome)
- [ ] Test all color combinations
- [ ] Ensure color is not sole indicator of meaning
- [ ] Add icons/patterns to supplement color

## Known Issues and Fixes

### Wheel Visualization
- [x] Add screen reader summary: "Your wheel has {N} categories. Highest: {label} at {rating}. Lowest: {label} at {rating}."
- [x] Add tabindex and keyboard interaction for slices
- [x] Ensure color is not sole differentiator (add patterns/icons)

### CategoryInput Drag-and-Drop
- [x] Provide keyboard alternative (up/down arrow buttons)
- [x] Screen reader announces reorder action
- [x] Drag handle has accessible label

### MicrophoneButton
- [x] Clear aria-label: "Start recording" / "Stop recording"
- [x] Visual state change (not just color)
- [x] Loading state announced

## Documentation

### Update README
- [ ] Add accessibility section
- [ ] Link to WCAG 2.1 AA compliance
- [ ] Document keyboard shortcuts
- [ ] List screen reader tested

### Component Documentation
- [ ] Add accessibility props to Storybook/docs
- [ ] Document ARIA usage
- [ ] Provide accessible examples

## Final Verification

- [ ] Zero Critical/Serious violations in axe
- [ ] Lighthouse Accessibility score: 100
- [ ] All pages navigable with keyboard
- [ ] Screen reader announces all content correctly
- [ ] prefers-reduced-motion respected
- [ ] All touch targets ≥44x44px
- [ ] Color contrast meets WCAG AA (4.5:1 text, 3:1 UI)

## Continuous Monitoring

1. Add axe to CI/CD pipeline
2. Run Lighthouse on every PR
3. Periodic manual screen reader testing
4. User feedback channel for accessibility issues

## Resources

- [WCAG 2.1 Guidelines](https://www.w3.org/WAI/WCAG21/quickref/)
- [axe DevTools](https://www.deque.com/axe/devtools/)
- [WebAIM Contrast Checker](https://webaim.org/resources/contrastchecker/)
- [Screen Reader Testing](https://webaim.org/articles/screenreader_testing/)
