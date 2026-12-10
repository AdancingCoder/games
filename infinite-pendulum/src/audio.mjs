import { MATERIALS } from './rules.mjs';

const impacts = {
  iron: { duration: 0.19, overtone: 3.4, overtoneGain: 0.18, bend: 0.92 },
  glass: { duration: 0.25, overtone: 2.7, overtoneGain: 0.16, bend: 0.98 },
  plastic: { duration: 0.07, overtone: 3.1, overtoneGain: 0.14, bend: 0.75 },
  rubber: { duration: 0.1, overtone: 2.4, overtoneGain: 0.08, bend: 0.5 },
};

function playTone(context, now, pitch, bend, duration, gain, type) {
  const voice = context.createOscillator();
  const volume = context.createGain();
  voice.type = type;
  voice.frequency.setValueAtTime(pitch, now);
  voice.frequency.exponentialRampToValueAtTime(pitch * bend, now + duration);
  volume.gain.setValueAtTime(0.001, now);
  volume.gain.linearRampToValueAtTime(gain, now + 0.004);
  volume.gain.exponentialRampToValueAtTime(0.001, now + duration);
  voice.connect(volume).connect(context.destination);
  voice.start(now);
  voice.stop(now + duration);
}

export function createAudio() {
  let context;
  return {
    async unlock() {
      const Audio = window.AudioContext ?? window.webkitAudioContext;
      if (!Audio) return false;
      try {
        if (!context || context.state === 'closed') context = new Audio();
        if (context.state !== 'running') await context.resume();
        return context.state === 'running';
      } catch {
        return false;
      }
    },
    hit(material, intensity) {
      if (context?.state !== 'running') return false;
      const { pitch } = MATERIALS[material];
      const { duration, overtone, overtoneGain, bend } = impacts[material];
      const now = context.currentTime;
      const body = material === 'iron' || material === 'plastic' ? 'triangle' : 'sine';
      playTone(context, now, pitch, bend, duration, 0.24 * intensity, body);
      playTone(context, now, pitch * overtone, bend, duration * 0.6, overtoneGain * intensity, 'sine');
      return true;
    },
  };
}
