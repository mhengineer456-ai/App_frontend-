const fs = require('fs');
const path = require('path');

const baseDir = path.resolve(__dirname, '..', 'node_modules', 'expo-modules-core', 'build');

if (!fs.existsSync(baseDir)) {
  console.log('[fix-expo-core] expo-modules-core not installed, skipping.');
  process.exit(0);
}

// 1. Patch ensureNativeModulesAreInstalled.native.js
const ensurePath = path.join(baseDir, 'ensureNativeModulesAreInstalled.native.js');
const ensureContent = `import { TurboModuleRegistry } from 'react-native';
import { EventEmitter, NativeModule, SharedObject, SharedRef } from './polyfill/CoreModule';

/**
 * Ensures that the native modules are installed in the current runtime.
 * Otherwise, it synchronously calls a native function that installs them.
 */
export function ensureNativeModulesAreInstalled() {
  if (globalThis.expo && globalThis.expo.EventEmitter) {
    return;
  }
  try {
    TurboModuleRegistry.get('ExpoModulesCore')?.installModules();
  } catch (error) {
    // Graceful fallback for Expo Go or early boot
  }
  if (!globalThis.expo) {
    globalThis.expo = {};
  }
  if (!globalThis.expo.EventEmitter) {
    globalThis.expo.EventEmitter = EventEmitter;
    globalThis.expo.NativeModule = NativeModule;
    globalThis.expo.SharedObject = SharedObject;
    globalThis.expo.SharedRef = SharedRef;
    globalThis.expo.modules = globalThis.expo.modules || {};
  }
}
`;
fs.writeFileSync(ensurePath, ensureContent, 'utf8');

// 2. Patch EventEmitter.js
const eventEmitterPath = path.join(baseDir, 'EventEmitter.js');
const eventEmitterContent = `'use client';
import { ensureNativeModulesAreInstalled } from './ensureNativeModulesAreInstalled';
import { EventEmitter as CoreEventEmitter } from './polyfill/CoreModule';
ensureNativeModulesAreInstalled();
export const EventEmitter = (globalThis.expo && globalThis.expo.EventEmitter) ? globalThis.expo.EventEmitter : CoreEventEmitter;
`;
fs.writeFileSync(eventEmitterPath, eventEmitterContent, 'utf8');

// 3. Patch NativeModule.js
const nativeModulePath = path.join(baseDir, 'NativeModule.js');
const nativeModuleContent = `'use client';
import { ensureNativeModulesAreInstalled } from './ensureNativeModulesAreInstalled';
import { NativeModule as CoreNativeModule } from './polyfill/CoreModule';
ensureNativeModulesAreInstalled();
export const NativeModule = (globalThis.expo && globalThis.expo.NativeModule) ? globalThis.expo.NativeModule : CoreNativeModule;
`;
fs.writeFileSync(nativeModulePath, nativeModuleContent, 'utf8');

// 4. Patch SharedObject.js
const sharedObjectPath = path.join(baseDir, 'SharedObject.js');
const sharedObjectContent = `'use client';
import { ensureNativeModulesAreInstalled } from './ensureNativeModulesAreInstalled';
import { SharedObject as CoreSharedObject } from './polyfill/CoreModule';
ensureNativeModulesAreInstalled();
export const SharedObject = (globalThis.expo && globalThis.expo.SharedObject) ? globalThis.expo.SharedObject : CoreSharedObject;
`;
fs.writeFileSync(sharedObjectPath, sharedObjectContent, 'utf8');

// 5. Patch SharedRef.js
const sharedRefPath = path.join(baseDir, 'SharedRef.js');
const sharedRefContent = `'use client';
import { ensureNativeModulesAreInstalled } from './ensureNativeModulesAreInstalled';
import { SharedRef as CoreSharedRef } from './polyfill/CoreModule';
ensureNativeModulesAreInstalled();
export const SharedRef = (globalThis.expo && globalThis.expo.SharedRef) ? globalThis.expo.SharedRef : CoreSharedRef;
`;
fs.writeFileSync(sharedRefPath, sharedRefContent, 'utf8');

console.log('[fix-expo-core] Successfully patched expo-modules-core EventEmitter, NativeModule, SharedObject, SharedRef and ensureNativeModulesAreInstalled.');

