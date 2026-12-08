const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const htmlPath = path.join(__dirname, '..', 'web', 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const appScript = [...html.matchAll(/<script\b(?!(?:[^>]*\bsrc\s*=))[^>]*>([\s\S]*?)<\/script>/gi)].at(-1)?.[1];
if (!appScript) throw new Error('UTS inline application script was not found.');

function createHarness(initialVoices) {
  const elements = new Map();
  const toastMessages = [];
  const listeners = new Map();
  const speechSynthesis = {
    voices: initialVoices,
    spoken: [],
    getVoices() {
      return this.voices;
    },
    addEventListener(eventName, listener) {
      listeners.set(eventName, listener);
    },
    removeEventListener(eventName, listener) {
      if (listeners.get(eventName) === listener) listeners.delete(eventName);
    },
    cancel() {},
    speak(utterance) {
      this.spoken.push(utterance);
    }
  };
  const createElement = () => ({
    value: '',
    textContent: '',
    disabled: false,
    options: [],
    classList: { add() {}, remove() {}, toggle() {} },
    replaceChildren() {
      this.options = [];
      this.value = '';
    },
    append(option) {
      this.options.push(option);
    }
  });
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, createElement());
      return elements.get(id);
    },
    createElement,
    querySelectorAll() {
      return [];
    }
  };
  class MockSpeechSynthesisUtterance {
    constructor(text) {
      this.text = text;
    }
  }
  const context = {
    window: { addEventListener() {}, speechSynthesis },
    document,
    localStorage: { getItem() { return null; }, setItem() {} },
    sessionStorage: { getItem() { return null; }, setItem() {} },
    navigator: {},
    SpeechSynthesisUtterance: MockSpeechSynthesisUtterance,
    URL,
    URLSearchParams,
    Blob,
    FormData,
    Event,
    Date,
    console,
    setTimeout,
    clearTimeout,
    toastMessages
  };
  vm.createContext(context);
  vm.runInContext(appScript, context);
  vm.runInContext('showToast = (message, type) => toastMessages.push({ message, type })', context);
  return { context, speechSynthesis, listeners, document };
}

const koreanVoice = { name: 'Korean voice', lang: 'ko-KR', voiceURI: 'ko-KR', default: true };
const usVoice = { name: 'US English voice', lang: 'en-US', voiceURI: 'en-US', default: false };
const ukVoice = { name: 'UK English voice', lang: 'en-GB', voiceURI: 'en-GB', default: false };

test('automatic speech selects English en-US ahead of the system-default Korean voice', async () => {
  const { context, speechSynthesis } = createHarness([koreanVoice, usVoice, ukVoice]);

  await context.speakText('Hello there.');

  assert.equal(speechSynthesis.spoken.length, 1);
  assert.equal(speechSynthesis.spoken[0].voice.voiceURI, 'en-US');
  assert.equal(speechSynthesis.spoken[0].lang, 'en-US');
});

test('a selected English voice is honored', async () => {
  const { context, speechSynthesis } = createHarness([koreanVoice, usVoice, ukVoice]);
  vm.runInContext("appState.voice.selectedSpeechVoiceURI = 'en-GB'", context);

  await context.speakText('Good morning.');

  assert.equal(speechSynthesis.spoken[0].voice.voiceURI, 'en-GB');
  assert.equal(speechSynthesis.spoken[0].lang, 'en-GB');
});

test('speech does not fall back to a non-English system voice', async () => {
  const { context, speechSynthesis } = createHarness([koreanVoice]);

  await context.speakText('This should not be spoken in Korean.');

  assert.equal(speechSynthesis.spoken.length, 0);
  assert.equal(context.document.getElementById('voice-output-state').textContent, 'ENGLISH VOICE NEEDED');
  assert.match(context.toastMessages[0].message, /No English speech voice is installed/);
});

test('speech waits for voices that load asynchronously', async () => {
  const { context, speechSynthesis, listeners } = createHarness([]);
  const speakPromise = context.speakText('Voices loaded.');
  speechSynthesis.voices = [usVoice];
  listeners.get('voiceschanged')();

  await speakPromise;

  assert.equal(speechSynthesis.spoken.length, 1);
  assert.equal(speechSynthesis.spoken[0].voice.voiceURI, 'en-US');
});

test('stopping while voices load prevents delayed speech', async () => {
  const { context, speechSynthesis, listeners } = createHarness([]);
  const speakPromise = context.speakText('Do not speak after stop.');
  context.stopSpeechOutput();
  speechSynthesis.voices = [usVoice];
  listeners.get('voiceschanged')();

  await speakPromise;

  assert.equal(speechSynthesis.spoken.length, 0);
});
