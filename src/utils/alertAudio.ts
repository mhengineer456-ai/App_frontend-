import { Platform, Vibration } from 'react-native';
import * as Haptics from 'expo-haptics';

let isAlarmRunning = false;
let webAudioContext: any = null;
let activeSirenOsc: any = null;
let activeSirenGain: any = null;
let activeLfo: any = null;
let hapticInterval: any = null;

/**
 * Starts continuous emergency alarm siren wail (Web Audio API)
 * Generates an authentic industrial/factory siren (800Hz - 1400Hz oscillating sweep)
 */
function startWebAlarmSiren() {
  try {
    if (Platform.OS !== 'web') return;
    const AudioContextClass = (window as any).AudioContext || (window as any).webkitAudioContext;
    if (!AudioContextClass) return;

    if (!webAudioContext || webAudioContext.state === 'closed') {
      webAudioContext = new AudioContextClass();
    }
    if (webAudioContext.state === 'suspended') {
      webAudioContext.resume().catch(() => {});
    }

    const ctx = webAudioContext;
    const now = ctx.currentTime;

    // Siren carrier oscillator (sawtooth wave for piercing alarm presence)
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(950, now);

    // LFO frequency modulator for continuous siren wail effect
    const lfo = ctx.createOscillator();
    lfo.type = 'triangle';
    lfo.frequency.setValueAtTime(3.5, now); // 3.5 cycles per sec = rapid emergency wail

    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(350, now); // sweeps frequency ±350Hz (600Hz to 1300Hz)
    lfo.connect(osc.frequency);

    gain.gain.setValueAtTime(0.35, now);
    osc.connect(gain);
    gain.connect(ctx.destination);

    lfo.start(now);
    osc.start(now);

    activeSirenOsc = osc;
    activeSirenGain = gain;
    activeLfo = lfo;
  } catch (err) {
    // Browser audio autoplay restrictions safe fallback
  }
}

/**
 * Stops continuous web siren
 */
function stopWebAlarmSiren() {
  try {
    if (activeSirenOsc) {
      activeSirenOsc.stop();
      activeSirenOsc.disconnect();
      activeSirenOsc = null;
    }
    if (activeLfo) {
      activeLfo.stop();
      activeLfo.disconnect();
      activeLfo = null;
    }
    if (activeSirenGain) {
      activeSirenGain.disconnect();
      activeSirenGain = null;
    }
    if (webAudioContext && webAudioContext.state !== 'closed') {
      webAudioContext.suspend().catch(() => {});
    }
  } catch (e) {
    // Safe cleanup
  }
}

/**
 * Starts continuous native alarm vibration pattern
 * Repeating alarm pattern: vibrate 600ms, pause 250ms, vibrate 600ms, pause 500ms...
 */
function startNativeAlarmPattern() {
  try {
    if (Platform.OS !== 'web') {
      // Vibrate continuously in an emergency alarm rhythm
      Vibration.vibrate([0, 600, 250, 600, 250, 600, 500], true);

      // Periodically trigger heavy haptic notification
      hapticInterval = setInterval(() => {
        if (!isAlarmRunning) return;
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }, 1200);
    }
  } catch (e) {
    // Safe execution
  }
}

/**
 * Stops native alarm vibration
 */
function stopNativeAlarmPattern() {
  try {
    if (Platform.OS !== 'web') {
      Vibration.cancel();
    }
    if (hapticInterval) {
      clearInterval(hapticInterval);
      hapticInterval = null;
    }
  } catch (e) {
    // Safe execution
  }
}

/**
 * Starts continuous alarm sound and vibration.
 * Rings indefinitely until stopContinuousAlarm() is pressed!
 */
export function startRepeatingAlertSound(): () => void {
  if (isAlarmRunning) {
    return stopRepeatingAlertSound;
  }

  isAlarmRunning = true;
  console.log('[AlertAudio] 🚨 CONTINUOUS ALARM SIREN STARTED (Ringing until STOP pressed)');

  if (Platform.OS === 'web') {
    startWebAlarmSiren();
  } else {
    startNativeAlarmPattern();
  }

  return stopRepeatingAlertSound;
}

/**
 * Stops the alarm sound and vibration immediately!
 */
export function stopRepeatingAlertSound(): void {
  if (!isAlarmRunning) return;

  console.log('[AlertAudio] 🛑 CONTINUOUS ALARM SIREN STOPPED BY USER');
  isAlarmRunning = false;

  stopWebAlarmSiren();
  stopNativeAlarmPattern();
}

export function isAlertSoundPlaying(): boolean {
  return isAlarmRunning;
}
