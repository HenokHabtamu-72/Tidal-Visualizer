import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { CameraControls } from '@react-three/drei';
import type CameraControlsImpl from 'camera-controls';
import { beatKick } from '../../lib/audio/rhythm';
import { cameraShot, glideShot } from '../../lib/visualization/cinematic';
import { REFERENCE_VIEW, SHEET_WIDTH, arrange, defaultViewFor, layoutFit, lensFov } from '../../lib/visualization/arrangements';
import type { Fit, Vec3 } from '../../lib/visualization/arrangements';
import { frame } from '../../lib/visualization/viewState';
import { useSessionStore } from '../../store/sessionStore';

export const DEFAULT_CAMERA = REFERENCE_VIEW;

/** Seconds of stillness after a user drag before automatic motion resumes. */
const IDLE_RESUME = 4;
/** Seconds to ease from wherever the camera is into a camera move. */
const CINE_BLEND = 1.6;
const POLAR = { min: 0.25, max: 1.47 };

const span = (v: { position: Vec3; target: Vec3 }) => Math.hypot(v.position[0] - v.target[0], v.position[1] - v.target[1], v.position[2] - v.target[2]);

const shotPos = new THREE.Vector3();
const shotTarget = new THREE.Vector3();
const fromPos = new THREE.Vector3();
const fromTarget = new THREE.Vector3();

export function CameraRig() {
  const controls = useRef<CameraControlsImpl>(null);
  const resetToken = useSessionStore((s) => s.cameraResetToken);
  const arrangement = useSessionStore((s) => s.settings.arrangement);
  const count = useSessionStore((s) => s.settings.layerCount);
  const spacing = useSessionStore((s) => s.settings.layerSpacing);
  const fit = layoutFit(arrangement, count, spacing);
  const lastInteraction = useRef(-Infinity);
  const clock = useRef(0);
  /** 0 → 1 while easing into a camera move; null when none is playing. */
  const blend = useRef<number | null>(null);
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  const aspectNow = useRef(aspect);
  aspectNow.current = aspect;

  const defaultView = (f: Fit) => {
    const view = defaultViewFor(f, aspectNow.current);
    return [...view.position, ...view.target] as const;
  };

  // Narrow and portrait frames widen the lens; the views move back to fit (see defaultViewFor).
  useEffect(() => {
    camera.fov = lensFov(aspect);
    camera.updateProjectionMatrix();
  }, [camera, aspect]);

  // The frame changed shape (say, a 9:16 recording): keep your angle, refit the distance.
  const lastAspect = useRef(aspect);
  useEffect(() => {
    const before = lastAspect.current;
    lastAspect.current = aspect;
    const c = controls.current;
    if (!c || Math.abs(before - aspect) < 1e-3) return;
    const ratio = span(defaultViewFor(fit, aspect)) / span(defaultViewFor(fit, before));
    if (Math.abs(ratio - 1) < 0.01) return;
    c.getPosition(fromPos);
    c.getTarget(fromTarget);
    fromPos.sub(fromTarget).multiplyScalar(ratio).add(fromTarget);
    void c.setLookAt(fromPos.x, fromPos.y, fromPos.z, fromTarget.x, fromTarget.y, fromTarget.z, useSessionStore.getState().rendering === null);
  }, [aspect, fit]);

  // Initial framing on mount; animated return on every reset request.
  useEffect(() => {
    const s = useSessionStore.getState().settings;
    void controls.current?.setLookAt(...defaultView(layoutFit(s.arrangement, s.layerCount, s.layerSpacing)), resetToken > 0);
    // Let the animated reset finish before automatic motion takes over again.
    if (resetToken > 0) lastInteraction.current = clock.current;
  }, [resetToken]);

  // A new arrangement, sheet count or spacing: glide to a view that frames the whole layout.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void controls.current?.setLookAt(...defaultView(fit), true);
    lastInteraction.current = clock.current;
  }, [fit]);

  useFrame((state, dt) => {
    clock.current += dt;
    const c = controls.current;
    if (!c) return;
    const s = useSessionStore.getState();
    const { autoOrbit, orbitSpeed, drift, cinematic, cameraMove, vibration } = s.settings;
    // Drops punch in and jolt the frame; the build before one pushes slowly in (Effects → Drop punch).
    const punch = s.settings.fxDrop;
    const cam = state.camera as THREE.PerspectiveCamera;
    const fov = lensFov(state.size.width / Math.max(1, state.size.height)) / (1 + punch * (0.11 * frame.drop + 0.05 * frame.build));
    if (Math.abs(cam.fov - fov) > 1e-4) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    const jolt = 0.35 * punch * frame.drop * frame.drop;
    void c.setFocalOffset(jolt * Math.sin(frame.songTime * 41), 0.6 * jolt * Math.sin(frame.songTime * 33 + 1.3), 0, false);
    const rendering = s.rendering !== null;
    const move = s.rendering ? s.rendering.camera : cinematic ? cameraMove : 'current';

    // A camera move runs on song time, so a video render flies exactly the path playback shows.
    if (move !== 'current') {
      // The low and overhead shots need more freedom than hand orbiting allows.
      c.minPolarAngle = 0.05;
      c.maxPolarAngle = Math.PI * 0.62;
      if (!rendering && clock.current - lastInteraction.current < IDLE_RESUME) {
        blend.current = null; // you're steering; ease back in from your view afterwards
        return;
      }
      if (blend.current === null) {
        blend.current = rendering ? 1 : 0;
        c.getPosition(fromPos);
        c.getTarget(fromTarget);
      }
      blend.current = rendering ? 1 : Math.min(1, blend.current + dt / CINE_BLEND);
      const layout = layoutFit(s.settings.arrangement, s.settings.layerCount, s.settings.layerSpacing);
      if (move === 'glide' && s.settings.arrangement !== 'halo') {
        // Ride the top sheet's playhead (window view: where the cursor sits; whole song: where it has got to).
        const v = s.layers[0].visual;
        const pose = arrange(s.settings.arrangement, 0, s.settings.layerCount, s.settings.layerSpacing);
        const moved = { position: [pose.position[0] + v.x, pose.position[1] + v.offset, pose.position[2] + v.z] as Vec3, rotation: pose.rotation };
        const u = (frame.playheadView - frame.viewStart) / Math.max(1e-6, frame.viewSpan);
        glideShot(moved, (Math.min(1, Math.max(0, u)) - 0.5) * SHEET_WIDTH, frame.songTime, shotPos, shotTarget);
      } else {
        cameraShot(move === 'glide' ? 'orbit' : move, layout, state.size.width / Math.max(1, state.size.height), frame.songTime, frame.duration, s.timeline.bpm, shotPos, shotTarget);
      }
      // A gentle push toward the subject on the beat and a touch of bass in the frame, as much as
      // Vibration allows; both rise smoothly, so nothing snaps between frames.
      shotPos.lerp(shotTarget, 0.03 * beatKick(frame.beat) * vibration);
      shotPos.y += frame.bass * frame.bass * 0.05 * vibration * (0.6 * Math.sin(frame.elapsed * 13) + 0.4 * Math.sin(frame.elapsed * 7.3 + 1));
      const e = blend.current * blend.current * (3 - 2 * blend.current);
      if (e < 1) {
        shotPos.lerpVectors(fromPos, shotPos, e);
        shotTarget.lerpVectors(fromTarget, shotTarget, e);
      }
      void c.setLookAt(shotPos.x, shotPos.y, shotPos.z, shotTarget.x, shotTarget.y, shotTarget.z, false);
      c.update(0);
      return;
    }
    if (blend.current !== null) {
      blend.current = null;
      c.minPolarAngle = POLAR.min;
      c.maxPolarAngle = POLAR.max;
    }

    if (clock.current - lastInteraction.current < IDLE_RESUME) return;
    const t = clock.current;
    let azimuth = 0;
    let polar = 0;
    if (autoOrbit) azimuth += orbitSpeed * 0.25 * dt;
    // A slow, restrained sway (±~12°) with a faint vertical breath.
    if (drift) {
      azimuth += 0.017 * Math.sin(t * 0.08) * dt;
      polar += 0.004 * Math.sin(t * 0.05 + 1.3) * dt;
    }
    if (azimuth || polar) void c.rotate(azimuth, polar, false);
  });

  return (
    <CameraControls
      ref={controls}
      makeDefault
      minDistance={7}
      maxDistance={60 * Math.max(1, fit.scale)}
      minPolarAngle={POLAR.min}
      maxPolarAngle={POLAR.max}
      smoothTime={0.35}
      draggingSmoothTime={0.14}
      onStart={() => (lastInteraction.current = Infinity)}
      onEnd={() => (lastInteraction.current = clock.current)}
    />
  );
}
