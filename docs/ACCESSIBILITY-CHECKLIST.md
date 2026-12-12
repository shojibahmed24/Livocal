# Livocal — Accessibility Device Checklist

**Updated:** 2026-12-13  
Run this on a real Android phone before release. Tests on desktop do not prove phone behaviour.

## 1. TalkBack

- [ ] Home: menu, search, tabs, New call/New status, Today card buttons announced with names.
- [ ] Call: mute, speaker, end, retry, language pair read as one item.
- [ ] Chat: back, voice call, translation, attach, emoji, send/mic, message actions.
- [ ] Freelancer: invoice remind, follow-up chips, pipeline card, file approve.
- [ ] Settings: every switch announces label + on/off state.
- [ ] No duplicate announcement for icon + visible text.

## 2. Large text (200%)

Set **Settings → Display → Font size** to maximum, then check:

- [ ] Home header, Today card, secure footer.
- [ ] Active call controls and timer.
- [ ] Chat composer and message bubbles.
- [ ] Invoice editor totals and action bar.
- [ ] Follow-up chips wrap without overflow.
- [ ] Language picker and country picker.
- [ ] RTL Arabic with large text.

## 3. Contrast and touch targets

- [ ] Accent aqua on light surfaces is not used for small body text.
- [ ] Muted text remains readable in light/dark.
- [ ] Icon-only buttons have at least 44×44 dp touch area.
- [ ] Focus/pressed states are visible.
- [ ] Error text is not colour-only; icon/text too.

## 4. Motion and sound

- [ ] Reduce Motion (system) stops non-essential animations.
- [ ] Haptics respect system settings.
- [ ] No sound-only success/error feedback.

## 5. Notifications

- [ ] Android 13+ permission prompt appears at a sensible time.
- [ ] Invoice/follow-up/digest notifications show localized text.
- [ ] Tap opens the invoice/CRM/digest screen.
- [ ] Cold start from a notification opens the right screen.
- [ ] Disabling a category in Settings cancels its pending reminders.

## 6. Report result

Record device, Android version, app version, pass/fail per section, and screenshots for failures.
