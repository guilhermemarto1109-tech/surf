"use strict";

const LOCATIONS = {
  teahupoo: { name: "Teahupo'o, Tahiti", level: 1, height: 7.4, width: 12, reach: 10.5, speed: 6.6, peel: 4.8, direction: 1, length: 50, thickness: 1.05, chop: 1, deep: 0x043f4a, light: 0x0b7a76, sky: 0x78a9b5, land: 0x315e4c },
  pipeline: { name: "Pipeline, Hawaii", level: 7, height: 8.3, width: 11, reach: 8.8, speed: 7.48, peel: 6.24, direction: -1, length: 34, thickness: .85, chop: 1.2, deep: 0x092c58, light: 0x1b6790, sky: 0x75a8ca, land: 0x526d49 },
  jbay: { name: "Jeffreys Bay, South Africa", level: 12, height: 5.4, width: 14, reach: 6.2, speed: 7.04, peel: 4.56, direction: 1, length: 80, thickness: .65, chop: .75, deep: 0x133b4d, light: 0x347980, sky: 0xa2bac3, land: 0x8c785f },
  nazare: { name: "Nazaré, Portugal", level: 16, height: 19, width: 20, reach: 8, speed: 7.7, peel: 5.4, direction: -1, length: 55, thickness: 1.7, chop: 2, deep: 0x142e41, light: 0x426b78, sky: 0x839da9, land: 0x756b61 },
  ranch: { name: "Surf Ranch", level: 1, height: 4.5, width: 10, reach: 5.5, speed: 5.5, peel: 4.2, direction: 1, length: 65, thickness: .45, chop: .25, deep: 0x0b5364, light: 0x2d99a2, sky: 0xa6c0bf, land: 0x9a8b6b }
};
function waveVariation(index, salt) {
  const n = Math.sin((index + 1) * 127.1 + (state.waveSeed + salt) * 311.7) * 43758.5453;
  return (n - Math.floor(n)) * 2 - 1;
}
