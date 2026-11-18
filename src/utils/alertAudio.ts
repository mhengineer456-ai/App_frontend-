import { Platform, Vibration } from 'react-native';
import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';

export interface AlertSoundOptions {
  poNumber?: string;
  supplierName?: string;
  scannerName?: string;
  isPreview?: boolean;
}

let isAlarmRunning = false;
let webAudioContext: any = null;
let activeToneInterval: any = null;
let speechRepeatTimeout: any = null;
let hapticInterval: any = null;
let activeNodes: any[] = [];
let cachedAlarmTone: string = 'alarm_siren';

export function setDefaultAlarmTone(tone: string) {
  if (tone) {
    cachedAlarmTone = tone;
  }
}

export function getDefaultAlarmTone(): string {
  return cachedAlarmTone;
}

// ---------------------------------------------------------------------------
// Web Audio API Helpers
// ---------------------------------------------------------------------------

function getAudioContext() {
  if (Platform.OS !== 'web') return null;
  const AudioContextClass =
    (window as any).AudioContext || (window as any).webkitAudioContext;
  if (!AudioContextClass) return null;

  if (!webAudioContext || webAudioContext.state === 'closed') {
    webAudioContext = new AudioContextClass();
  }
  if (webAudioContext.state === 'suspended') {
    webAudioContext.resume().catch(() => {});
  }
  return webAudioContext;
}

function clearWebAudioNodes() {
  activeNodes.forEach((node) => {
    try {
      if (typeof node.stop === 'function') node.stop();
      if (typeof node.disconnect === 'function') node.disconnect();
    } catch {}
  });
  activeNodes = [];
}

/**
 * Industrial Factory Siren Wail
 * Continuous 800Hz - 1400Hz frequency-modulated sweep
 */
function playIndustrialSiren(ctx: any) {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(950, now);

  const lfo = ctx.createOscillator();
  lfo.type = 'triangle';
  lfo.frequency.setValueAtTime(3.5, now);

  const lfoGain = ctx.createGain();
  lfoGain.gain.setValueAtTime(350, now);
  lfo.connect(osc.frequency);

  gain.gain.setValueAtTime(0.35, now);
  osc.connect(gain);
  gain.connect(ctx.destination);

  lfo.start(now);
  osc.start(now);

  activeNodes.push(osc, lfo, gain, lfoGain);
}

/**
 * Incoming Phone Call Ringtone
 * Dual-tone telephone ringing (400Hz + 450Hz sine waves)
 * Cadence: 1.8s ring burst, 1.2s silence pause
 */
function startPhoneRingtone(ctx: any) {
  function triggerBurst() {
    if (!isAlarmRunning) return;
    try {
      const now = ctx.currentTime;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();

      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(400, now);

      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(450, now);

      gain.gain.setValueAtTime(0, now);
      // Fade in quickly
      gain.gain.linearRampToValueAtTime(0.35, now + 0.05);
      // Ring steady for 1.7s
      gain.gain.setValueAtTime(0.35, now + 1.65);
      // Fade out
      gain.gain.linearRampToValueAtTime(0, now + 1.8);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(ctx.destination);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 1.85);
      osc2.stop(now + 1.85);

      activeNodes.push(osc1, osc2, gain);
    } catch {}
  }

  // Trigger initial ring immediately
  triggerBurst();
  // Repeat every 3 seconds (1.8s ring + 1.2s pause)
  activeToneInterval = setInterval(triggerBurst, 3000);
}

/**
 * Rapid Warning Beeps
 * 1200Hz high-urgency pulsed beeps (120ms on, 80ms off)
 */
function startRapidBeeps(ctx: any) {
  function beep() {
    if (!isAlarmRunning) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(1200, now);

      gain.gain.setValueAtTime(0.25, now);
      gain.gain.setValueAtTime(0.25, now + 0.1);
      gain.gain.linearRampToValueAtTime(0, now + 0.12);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.13);
      activeNodes.push(osc, gain);
    } catch {}
  }

  beep();
  activeToneInterval = setInterval(beep, 200);
}

/**
 * High Urgency Resonating Chime
 * Dual harmonic bell chime (587Hz + 880Hz) with decaying echo
 */
function startUrgentChime(ctx: any) {
  function chime() {
    if (!isAlarmRunning) return;
    try {
      const now = ctx.currentTime;
      [587.33, 880].forEach((freq) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now);

        gain.gain.setValueAtTime(0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 1.2);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(now);
        osc.stop(now + 1.25);
        activeNodes.push(osc, gain);
      });
    } catch {}
  }

  chime();
  activeToneInterval = setInterval(chime, 1400);
}

/**
 * Radar Ping Pulse
 * Sonar ping pulse swept 1800Hz -> 600Hz
 */
function startRadarPing(ctx: any) {
  function ping() {
    if (!isAlarmRunning) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1800, now);
      osc.frequency.exponentialRampToValueAtTime(600, now + 0.35);

      gain.gain.setValueAtTime(0.35, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.55);
      activeNodes.push(osc, gain);
    } catch {}
  }

  ping();
  activeToneInterval = setInterval(ping, 900);
}

/**
 * Short attention ping before spoken voice announcement
 */
function playAttentionPing(ctx: any) {
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(700, now);
    osc.frequency.linearRampToValueAtTime(1050, now + 0.15);

    gain.gain.setValueAtTime(0.25, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.25);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + 0.28);
    activeNodes.push(osc, gain);
  } catch {}
}

/**
 * Siren burst (1.5s) for Siren + Voice Combo
 */
function playSirenBurst(ctx: any, durationSec = 1.5): Promise<void> {
  return new Promise((resolve) => {
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(800, now);
      osc.frequency.linearRampToValueAtTime(1300, now + durationSec / 2);
      osc.frequency.linearRampToValueAtTime(800, now + durationSec);

      gain.gain.setValueAtTime(0.3, now);
      gain.gain.linearRampToValueAtTime(0, now + durationSec);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + durationSec + 0.05);
      activeNodes.push(osc, gain);

      setTimeout(resolve, durationSec * 1000);
    } catch {
      resolve();
    }
  });
}

// ---------------------------------------------------------------------------
// Voice Speech Synthesis (Cross-Platform Native & Web)
// ---------------------------------------------------------------------------

function buildVoiceSpeechText(
  toneId: string,
  options?: AlertSoundOptions
): { text: string; lang: string } {
  const isHi = toneId === 'voice_hi';
  const po = options?.poNumber ? options.poNumber.trim() : '';

  if (isHi) {
    if (po) {
      return {
        text: `Dhyan dein! Naya Purchase Order aaya hai. PO Number ${po}. Kripya turant check karein!`,
        lang: 'hi-IN',
      };
    }
    return {
      text: 'Dhyan dein! Naya Purchase Order aaya hai. Kripya turant screen check karein!',
      lang: 'hi-IN',
    };
  }

  // English (voice_en, voice_siren, or default voice)
  if (po) {
    return {
      text: `Attention! New Purchase Order received. Order ${po}. Please check your screen immediately!`,
      lang: 'en-IN',
    };
  }
  return {
    text: 'Attention! New Purchase Order received. Please check your screen immediately!',
    lang: 'en-IN',
  };
}

/**
 * Speaks a single utterance via expo-speech or Web Speech API
 */
function speakUtterance(text: string, lang: string): Promise<void> {
  return new Promise((resolve) => {
    if (!isAlarmRunning) {
      resolve();
      return;
    }

    // Web Speech API
    if (
      Platform.OS === 'web' &&
      typeof window !== 'undefined' &&
      'speechSynthesis' in window
    ) {
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = lang;
        utterance.rate = 0.95;
        utterance.pitch = 1.0;
        utterance.volume = 1.0;

        let hasEnded = false;
        utterance.onend = () => {
          if (!hasEnded) {
            hasEnded = true;
            resolve();
          }
        };
        utterance.onerror = () => {
          if (!hasEnded) {
            hasEnded = true;
            resolve();
          }
        };

        // Safety timeout in case onend never fires
        setTimeout(() => {
          if (!hasEnded) {
            hasEnded = true;
            resolve();
          }
        }, 6000);

        window.speechSynthesis.speak(utterance);
        return;
      } catch (err) {
        console.warn('[AlertAudio] Web speech synthesis fallback:', err);
      }
    }

    // Native expo-speech
    try {
      let hasEnded = false;
      Speech.stop().catch(() => {});

      Speech.speak(text, {
        language: lang,
        pitch: 1.0,
        rate: 0.95,
        onDone: () => {
          if (!hasEnded) {
            hasEnded = true;
            resolve();
          }
        },
        onError: () => {
          if (!hasEnded) {
            hasEnded = true;
            resolve();
          }
        },
        onStopped: () => {
          if (!hasEnded) {
            hasEnded = true;
            resolve();
          }
        },
      });

      // Safety timeout
      setTimeout(() => {
        if (!hasEnded) {
          hasEnded = true;
          resolve();
        }
      }, 6000);
    } catch (err) {
      console.warn('[AlertAudio] Speech.speak error:', err);
      resolve();
    }
  });
}

/**
 * Loops the voice alert continuously until alarm is stopped
 */
async function startContinuousVoiceLoop(
  toneId: string,
  options?: AlertSoundOptions
) {
  const { text, lang } = buildVoiceSpeechText(toneId, options);
  const isSirenCombo = toneId === 'voice_siren';

  async function loop() {
    if (!isAlarmRunning) return;

    if (Platform.OS === 'web') {
      const ctx = getAudioContext();
      if (ctx) {
        if (isSirenCombo) {
          await playSirenBurst(ctx, 1.6);
        } else {
          playAttentionPing(ctx);
          await new Promise((r) => setTimeout(r, 200));
        }
      }
    }

    if (!isAlarmRunning) return;

    await speakUtterance(text, lang);

    if (!isAlarmRunning) return;

    // Wait 1.8 seconds between repeated spoken announcements
    speechRepeatTimeout = setTimeout(loop, 1800);
  }

  loop();
}

// ---------------------------------------------------------------------------
// Native Vibration Patterns
// ---------------------------------------------------------------------------

function startNativeAlarmVibration(toneId: string) {
  try {
    if (Platform.OS === 'web') return;

    if (toneId === 'ringtone_phone') {
      // Incoming phone call rhythm: vibrate 1s, pause 800ms, vibrate 1s, pause 1.5s
      Vibration.vibrate([0, 1000, 800, 1000, 1500], true);
      hapticInterval = setInterval(() => {
        if (!isAlarmRunning) return;
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
      }, 1500);
    } else if (toneId === 'voice_en' || toneId === 'voice_hi') {
      // Gentle pulsing cadence while voice is speaking
      Vibration.vibrate([0, 400, 250, 400, 1000], true);
      hapticInterval = setInterval(() => {
        if (!isAlarmRunning) return;
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      }, 2000);
    } else {
      // Emergency rapid factory alert vibration
      Vibration.vibrate([0, 600, 250, 600, 250, 600, 500], true);
      hapticInterval = setInterval(() => {
        if (!isAlarmRunning) return;
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }, 1200);
    }
  } catch {}
}

function stopNativeVibration() {
  try {
    if (Platform.OS !== 'web') {
      Vibration.cancel();
    }
    if (hapticInterval) {
      clearInterval(hapticInterval);
      hapticInterval = null;
    }
  } catch {}
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Starts continuous alarm sound, ringtone, or spoken voice alert.
 * Rings or speaks indefinitely until stopRepeatingAlertSound() is pressed!
 *
 * Supported tone IDs:
 *  - 'voice_hi'       : Spoken Hindi voice ("Dhyan dein! Naya PO aaya hai...")
 *  - 'voice_en'       : Spoken English voice ("Attention! New Purchase Order received...")
 *  - 'voice_siren'    : Siren burst + Spoken announcement combo
 *  - 'ringtone_phone' : Classic incoming telephone call ringtone
 *  - 'alarm_siren'    : Industrial factory siren wail (default)
 *  - 'industrial_beep': Fast pulsating urgent warning beeps
 *  - 'chime_loud'     : High urgency resonating echo chime
 *  - 'radar_alert'    : Piercing sonar radar ping
 */
export function startRepeatingAlertSound(
  toneId?: string,
  options?: AlertSoundOptions
): () => void {
  // If already running with another tone, silence first then switch
  if (isAlarmRunning) {
    stopRepeatingAlertSound();
  }

  isAlarmRunning = true;
  const effectiveTone = toneId || cachedAlarmTone || 'alarm_siren';

  console.log(
    `[AlertAudio] 🚨 ALARM TRIGGERED -> tone: "${effectiveTone}"`,
    options?.poNumber ? `(PO: ${options.poNumber})` : ''
  );

  // 1. Native Vibration
  startNativeAlarmVibration(effectiveTone);

  // 2. Play based on tone type
  if (
    effectiveTone === 'voice_hi' ||
    effectiveTone === 'voice_en' ||
    effectiveTone === 'voice_siren'
  ) {
    // Spoken Voice Alert (Both Native & Web)
    startContinuousVoiceLoop(effectiveTone, options);
  } else {
    // Audio Tone / Ringtone (Web Audio API)
    if (Platform.OS === 'web') {
      const ctx = getAudioContext();
      if (ctx) {
        switch (effectiveTone) {
          case 'ringtone_phone':
            startPhoneRingtone(ctx);
            break;
          case 'industrial_beep':
            startRapidBeeps(ctx);
            break;
          case 'chime_loud':
            startUrgentChime(ctx);
            break;
          case 'radar_alert':
            startRadarPing(ctx);
            break;
          case 'alarm_siren':
          default:
            playIndustrialSiren(ctx);
            break;
        }
      }
    }
  }

  return stopRepeatingAlertSound;
}

/**
 * Stops all alarm sounds, ringtones, voice speech, and vibration immediately!
 */
export function stopRepeatingAlertSound(): void {
  if (!isAlarmRunning) return;

  console.log('[AlertAudio] 🛑 ALARM / RINGTONE / VOICE STOPPED BY USER');
  isAlarmRunning = false;

  // Clear timers
  if (activeToneInterval) {
    clearInterval(activeToneInterval);
    activeToneInterval = null;
  }
  if (speechRepeatTimeout) {
    clearTimeout(speechRepeatTimeout);
    speechRepeatTimeout = null;
  }

  // Stop Web Audio nodes
  clearWebAudioNodes();
  if (webAudioContext && webAudioContext.state !== 'closed') {
    try {
      webAudioContext.suspend().catch(() => {});
    } catch {}
  }

  // Stop Native & Web Speech
  try {
    Speech.stop().catch(() => {});
  } catch {}
  if (
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    'speechSynthesis' in window
  ) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }

  // Stop Vibration & Haptics
  stopNativeVibration();
}

export function isAlertSoundPlaying(): boolean {
  return isAlarmRunning;
}
