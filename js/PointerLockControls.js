import { Euler, EventDispatcher, Vector3 } from '../vendor/three.module.js';

const _euler = new Euler(0, 0, 0, 'YXZ');
const _vector = new Vector3();
const _changeEvent = { type: 'change' };
const _lockEvent = { type: 'lock' };
const _unlockEvent = { type: 'unlock' };
const _PI_2 = Math.PI / 2;

// Safe wrapper: pointer lock is optional. A refusal is a recoverable UI event,
// never an unhandled promise rejection. Keyboard look is provided by input.js.
class PointerLockControls extends EventDispatcher {
  constructor(camera, domElement) {
    super();
    this.camera = camera;
    this.domElement = domElement;
    this.isLocked = false;
    this.minPolarAngle = 0;
    this.maxPolarAngle = Math.PI;
    this.pointerSpeed = 1.0;
    this._requestId = 0;
    this._onMouseMove = onMouseMove.bind(this);
    this._onPointerlockChange = onPointerlockChange.bind(this);
    this._onPointerlockError = onPointerlockError.bind(this);
    this.connect();
  }
  connect() {
    const doc = this.domElement.ownerDocument;
    doc.addEventListener('mousemove', this._onMouseMove);
    doc.addEventListener('pointerlockchange', this._onPointerlockChange);
    doc.addEventListener('pointerlockerror', this._onPointerlockError);
  }
  disconnect() {
    const doc = this.domElement.ownerDocument;
    doc.removeEventListener('mousemove', this._onMouseMove);
    doc.removeEventListener('pointerlockchange', this._onPointerlockChange);
    doc.removeEventListener('pointerlockerror', this._onPointerlockError);
  }
  dispose() { this.disconnect(); }
  getObject() { return this.camera; }
  getDirection(v) { return v.set(0, 0, -1).applyQuaternion(this.camera.quaternion); }
  moveForward(distance) {
    _vector.setFromMatrixColumn(this.camera.matrix, 0);
    _vector.crossVectors(_vector, this.camera.up, _vector);
    this.camera.position.addScaledVector(_vector, distance);
  }
  moveRight(distance) {
    _vector.setFromMatrixColumn(this.camera.matrix, 0);
    this.camera.position.addScaledVector(_vector, distance);
  }
  lock() {
    const request = this.domElement.requestPointerLock;
    if (typeof request !== 'function' || this.isLocked) return false;
    const requestId = ++this._requestId;
    try {
      // Raw (unadjusted) mouse input is optional and unsupported in some
      // Chromium configurations. Ordinary pointer lock provides mouse look
      // everywhere; do not fail the resume flow when raw input is unavailable.
      const pending = request.call(this.domElement);
      if (pending?.catch) {
        pending.catch(error => {
          if (requestId === this._requestId && !this.isLocked) this.dispatchEvent({ type: 'error', error });
        });
      }
    } catch (error) {
      if (requestId === this._requestId && !this.isLocked) this.dispatchEvent({ type: 'error', error });
      return false;
    }
    return true;
  }
  unlock() {
    // Invalidate late rejection from a lock request superseded by opening a panel.
    this._requestId++;
    const doc = this.domElement.ownerDocument;
    if (this.isLocked || doc.pointerLockElement === this.domElement) {
      this.isLocked = false;
      doc.exitPointerLock();
      this.dispatchEvent(_unlockEvent);
    }
  }
}
function onMouseMove(event) {
  if (this.isLocked === false) return;
  _euler.setFromQuaternion(this.camera.quaternion);
  _euler.y -= event.movementX * 0.002 * this.pointerSpeed;
  _euler.x -= event.movementY * 0.002 * this.pointerSpeed;
  _euler.x = Math.max(_PI_2 - this.maxPolarAngle, Math.min(_PI_2 - this.minPolarAngle, _euler.x));
  this.camera.quaternion.setFromEuler(_euler);
  this.dispatchEvent(_changeEvent);
}
function onPointerlockChange() {
  if (this.domElement.ownerDocument.pointerLockElement === this.domElement) {
    this._requestId++;
    this.isLocked = true;
    this.dispatchEvent(_lockEvent);
  } else {
    const wasLocked = this.isLocked;
    this.isLocked = false;
    if (wasLocked) this.dispatchEvent(_unlockEvent);
  }
}
function onPointerlockError() {
  this._requestId++;
  if (!this.isLocked) this.dispatchEvent({ type: 'error' });
}
export { PointerLockControls };
