/*!
 * audio-player.js – Morse code audio playback module
 * Part of Morse.js (https://github.com/phieri/Morse.js)
 *
 * Copyright (c) 2010–2012 Mattt Thompson
 *               2024–     Philip Eriksson
 * Licensed under the MIT license.
 */

/* global define, module, Audio, Blob, URL */
(function (root, factory) {
  'use strict';
  if (typeof define === 'function' && define.amd) {
    define([], factory);
  } else if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MorseAudioPlayer = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis
  : typeof window !== 'undefined' ? window : this,
function () {
  'use strict';

  var AudioContextConstructor =
    typeof window !== 'undefined'
      ? window.AudioContext
      : null;

  var context = null;
  var currentGain = null;
  var audioElement = null;
  var blobUrl = null;

  function isFiniteNumber(value) {
    return typeof value === 'number' && isFinite(value);
  }

  function clampVolume(volume) {
    return Math.max(0, Math.min(1, volume));
  }

  function resolvePlaybackMode(mode) {
    if (mode === 'wav-blob') {
      return 'wav-blob';
    }
    if (mode === 'web-audio') {
      return 'web-audio';
    }
    return AudioContextConstructor ? 'web-audio' : 'wav-blob';
  }

  function normalizeOptions(options) {
    var opts = options || {};
    var wpm = isFiniteNumber(opts.wpm) && opts.wpm > 0 ? opts.wpm : 12;
    var unit = isFiniteNumber(opts.unit) && opts.unit > 0
      ? opts.unit
      : 1.2 / wpm;
    var frequency = isFiniteNumber(opts.frequency) && opts.frequency > 0
      ? opts.frequency
      : 440;
    var volume = isFiniteNumber(opts.volume)
      ? clampVolume(opts.volume)
      : 0.5;
    var sampleRate = isFiniteNumber(opts.sampleRate) && opts.sampleRate > 0
      ? Math.round(opts.sampleRate)
      : 8000;

    return {
      wpm: wpm,
      unit: unit,
      frequency: frequency,
      volume: volume,
      sampleRate: sampleRate,
      mode: resolvePlaybackMode(opts.mode)
    };
  }

  function getAudioContext() {
    if (!context && AudioContextConstructor) {
      context = new AudioContextConstructor();
    }
    return context;
  }

  function scheduleOscillator(ctx, destination, frequency, startTime, duration) {
    var oscillator = ctx.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;
    oscillator.connect(destination);
    oscillator.start(startTime);
    oscillator.stop(startTime + duration);
  }

  function getSymbolLength(symbolString, unit, sampleRate) {
    var symbolText = typeof symbolString === 'string' ? symbolString : '';
    var length = 0;

    for (var i = 0; i < symbolText.length; i++) {
      var ch = symbolText.charAt(i);
      if (ch === '.') {
        length += Math.round(sampleRate * unit) * 2;
      } else if (ch === '_') {
        length += Math.round(sampleRate * unit * 3) +
          Math.round(sampleRate * unit);
      } else if (ch === '|') {
        length += Math.round(sampleRate * unit * 7);
      } else {
        length += Math.round(sampleRate * unit * 3);
      }
    }

    return length;
  }

  function playWithWebAudio(symbolString, opts) {
    var ctx = getAudioContext();
    if (!ctx) {
      return playWithWavBlob(symbolString, opts);
    }

    return new Promise(function (resolve) {
      var gainNode = ctx.createGain();
      gainNode.gain.value = opts.volume;
      gainNode.connect(ctx.destination);
      currentGain = gainNode;

      var startTime = ctx.currentTime + 0.05;
      var symbolText = typeof symbolString === 'string' ? symbolString : '';

      for (var i = 0; i < symbolText.length; i++) {
        var ch = symbolText.charAt(i);
        if (ch === '.') {
          scheduleOscillator(ctx, gainNode, opts.frequency, startTime, opts.unit);
          startTime += opts.unit * 2;
        } else if (ch === '_') {
          scheduleOscillator(ctx, gainNode, opts.frequency, startTime, opts.unit * 3);
          startTime += opts.unit * 4;
        } else if (ch === '|') {
          startTime += opts.unit * 7;
        } else {
          startTime += opts.unit * 3;
        }
      }

      var remaining = Math.max((startTime - ctx.currentTime) * 1000, 0);
      setTimeout(resolve, remaining);
    });
  }

  function writeAscii(view, offset, text) {
    for (var i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  }

  function buildWavBuffer(symbolString, opts) {
    var channels = 1;
    var bitsPerSample = 16;
    var sampleRate = opts.sampleRate;
    var blockAlign = channels * bitsPerSample / 8;
    var totalSamples = getSymbolLength(symbolString, opts.unit, sampleRate);
    var dataBytes = totalSamples * blockAlign;
    var buffer = new ArrayBuffer(44 + dataBytes);
    var view = new DataView(buffer);
    var maxAmplitude = Math.round(opts.volume * 32767);
    var phaseStep = 2 * Math.PI * opts.frequency / sampleRate;
    var symbolText = typeof symbolString === 'string' ? symbolString : '';
    var sampleOffset = 44;

    writeAscii(view, 0, 'RIFF');
    view.setUint32(4, 36 + dataBytes, true);
    writeAscii(view, 8, 'WAVE');
    writeAscii(view, 12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, bitsPerSample, true);
    writeAscii(view, 36, 'data');
    view.setUint32(40, dataBytes, true);

    function writeSilence(lengthUnits) {
      var samples = Math.round(sampleRate * opts.unit * lengthUnits);
      for (var i = 0; i < samples; i++) {
        view.setInt16(sampleOffset, 0, true);
        sampleOffset += 2;
      }
    }

    function writeTone(lengthUnits) {
      var samples = Math.round(sampleRate * opts.unit * lengthUnits);
      for (var i = 0; i < samples; i++) {
        var amplitude = Math.round(maxAmplitude *
          Math.sin(phaseStep * i));
        view.setInt16(sampleOffset, amplitude, true);
        sampleOffset += 2;
      }
    }

    for (var i = 0; i < symbolText.length; i++) {
      var ch = symbolText.charAt(i);
      if (ch === '.') {
        writeTone(1);
        writeSilence(1);
      } else if (ch === '_') {
        writeTone(3);
        writeSilence(1);
      } else if (ch === '|') {
        writeSilence(7);
      } else {
        writeSilence(3);
      }
    }

    return buffer;
  }

  function revokeBlobUrl() {
    if (blobUrl) {
      URL.revokeObjectURL(blobUrl);
      blobUrl = null;
    }
  }

  function playWithWavBlob(symbolString, opts) {
    return new Promise(function (resolve, reject) {
      var wavBuffer = buildWavBuffer(symbolString, opts);
      var blob = new Blob([wavBuffer], { type: 'audio/wav' });

      revokeBlobUrl();
      blobUrl = URL.createObjectURL(blob);

      if (!audioElement) {
        audioElement = new Audio();
      }
      audioElement.pause();
      audioElement.src = blobUrl;
      audioElement.onended = function () {
        revokeBlobUrl();
        resolve();
      };
      audioElement.onerror = function () {
        reject(new Error('Morse.js: WAV playback failed.'));
      };

      var playResult = audioElement.play();
      if (playResult && typeof playResult.catch === 'function') {
        playResult.catch(reject);
      }
    });
  }

  function stopPlayback() {
    if (currentGain) {
      try {
        currentGain.disconnect();
      } catch (error) {
        // A gain node can already be disconnected; stopping remains best-effort.
      }
      currentGain = null;
    }

    if (audioElement) {
      audioElement.pause();
      audioElement.onended = null;
      audioElement.onerror = null;
      audioElement.removeAttribute('src');
      audioElement.load();
    }
    revokeBlobUrl();
  }

  function playMorseSymbols(symbolString, options) {
    stopPlayback();

    var opts = normalizeOptions(options);
    if (opts.mode === 'web-audio' && AudioContextConstructor) {
      return playWithWebAudio(symbolString, opts);
    }
    return playWithWavBlob(symbolString, opts);
  }

  return {
    playMorseSymbols: playMorseSymbols,
    stopPlayback: stopPlayback
  };
}));
