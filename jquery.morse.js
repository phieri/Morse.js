/*!
 * Morse.js
 * A jQuery Plugin that annotates text with Morse Code
 * https://github.com/phieri/Morse.js
 *
 * Copyright (c) 2010–2012 Mattt Thompson
 *               2024–     Philip Eriksson
 * Licensed under the MIT license.
 *
 * Supports UMD (AMD, CommonJS, browser global).
 * In a browser, load src/audio-player.js before this file, then jQuery.
 */

/* global define, module */
(function (root, factory) {
  'use strict';
  if (typeof define === 'function' && define.amd) {
    // AMD – e.g. RequireJS
    define(['jquery', './src/audio-player'], factory);
  } else if (typeof module === 'object' && module.exports) {
    // CommonJS / Node.js bundler
    module.exports = factory(require('jquery'), require('./src/audio-player'));
  } else {
    factory(root.jQuery || root.$, root.MorseAudioPlayer);
  }
}(typeof globalThis !== 'undefined' ? globalThis
  : typeof window    !== 'undefined' ? window : this,
function ($, MorseAudioPlayer) {
  'use strict';

  var Morse = {
    wpm: 12,
    code: {
      "a": "._",    "b": "_...",  "c": "_._.",  "d": "_..",
      "e": ".",     "f": ".._.",  "g": "__.",   "h": "....",
      "i": "..",    "j": ".___",  "k": "_._",   "l": "._..",
      "m": "__",    "n": "_.",    "o": "___",   "p": ".__.",
      "q": "__._",  "r": "._.",   "s": "...",   "t": "_",
      "u": ".._",   "v": "..._",  "w": ".__",   "x": "_.._",
      "y": "_.__",  "z": "__..",  "å": ".__._", "ä": "._._",
      "ö": "___.",  " ": " ",

      "1": ".____", "2": "..___", "3": "...__", "4": "...._", "5": ".....",
      "6": "_....", "7": "__...", "8": "___..", "9": "____.", "0": "_____",

      /*
       * Note: Some operators prefer "!" as "___." and others as "_._.__"
       * ARRL message format has most punctuation spelled out, as many symbols'
       * encodings conflict with procedural signals (e.g. "=" and "BT").
       */
      ".": "._._._", ",": "__..__", "?": "..__..",  "'": ".____.",
      "/": "_.._.",  "(": "_.__.",  ")": "_.__._",  "&": "._...",
      ":": "___...", ";": "_._._.", "=": "_..._",   "+": "._._.",
      "-": "_...._", "_": "..__._", "\"": "._.._.", "$": "..._.._",
      "!": "_._.__", "@": ".__._."
    },

    annotate: function (el) {
      var $el = $(el);
      var text = $el.text().trim();
      var tokens = text ? text.split(/\s+/) : [];

      $el.empty();

      var rubyElements = [];
      for (var i = 0; i < tokens.length; i++) {
        var token = tokens[i];
        rubyElements.push(Morse.createRubyNode(token, Morse.encodeToken(token)));
      }

      if (rubyElements.length > 0) {
        $el.append(rubyElements);
      }

      $el.each(function () {
        var $element = $(this);
        $element.off('click.morsePlugin');
        $element.on('click.morsePlugin', function () {
          Morse.emit.call(this);
        });
      });
    },

    encodeToken: function (token) {
      var symbols = [];
      var text = typeof token === 'string' ? token : '';
      for (var i = 0; i < text.length; i++) {
        var char = text.charAt(i);
        var symbol = Morse.code[char.toLowerCase()];
        if (symbol) {
          symbols.push(symbol);
        }
      }
      return symbols;
    },

    createRubyNode: function (token, symbols) {
      var ruby = $('<ruby class="morse-code"></ruby>');
      ruby.append($('<rb></rb>').text(token));
      ruby.append($('<rt></rt>').text(symbols.join(' ') + '\u00A0'));
      return ruby;
    },

    emit: function () {
      if (!MorseAudioPlayer) {
        console.warn('Morse.js: audio-player.js not loaded - audio playback unavailable.');
        return;
      }

      var symbols = [];
      var $el = $(this);
      $el.find('rt').each(function () {
        symbols.push($(this).text());
      });

      // Delegate audio generation and playback entirely to MorseAudioPlayer.
      // Returns a Promise that resolves when playback finishes.
      return MorseAudioPlayer.playMorseSymbols(symbols.join('|'), { wpm: Morse.wpm });
    }
  };

  $.fn.extend({
    morseCode: function (options) {
      if (options && typeof options.wpm === 'number' &&
          isFinite(options.wpm) && options.wpm > 0) {
        Morse.wpm = options.wpm;
      }
      return this.each(function () {
        Morse.annotate(this);
      });
    }
  });

  return Morse;
}));

