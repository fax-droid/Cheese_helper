/* Patricia WASM worker: send UCI strings, receive UCI strings. */
'use strict';
importScripts('patricia.js');
const queue = [];
let waiter = null;
let engine = null;
self.onmessage = ({data}) => {
  if (typeof data !== 'string' || data.length > 30000 || /[\r\n\0]/.test(data)) {
    postMessage('info string ERROR: expected one UCI command (max 30000 characters)');
    return;
  }
  const command = data.trim();
  if (!command) return;
  if (command === 'quit') { self.close(); return; }
  if (command === 'stop' && engine?.searching) { engine.shouldStop = true; return; }
  if (command === 'isready' && engine?.searching) { postMessage('readyok'); return; }
  if (engine?.searching && /^(position|ucinewgame|go|setoption)\b/.test(command)) engine.shouldStop = true;
  if (queue.length >= 256) { postMessage('info string ERROR: command queue full'); return; }
  if (waiter) { const resolve = waiter; waiter = null; resolve(command); }
  else queue.push(command);
};
createPatricia({
  locateFile: name => new URL(name, self.location.href).href,
  print: line => postMessage(line),
  printErr: line => postMessage('info string stderr: ' + line),
  readCommand: () => queue.length ? Promise.resolve(queue.shift()) : new Promise(resolve => {waiter = resolve;}),
  onAbort: reason => postMessage('info string ERROR: engine aborted: ' + reason)
}).then(module => {
  engine = module;
  postMessage('info string Patricia WASM loaded');
  module.callMain([]);
}).catch(error => postMessage('info string ERROR: ' + error.message));
