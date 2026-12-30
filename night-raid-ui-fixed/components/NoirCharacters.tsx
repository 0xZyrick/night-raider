import {useFrame} from '@react-three/fiber';
import React, {forwardRef, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {THEME} from '../constants';

export interface OperativeModelProps {
  moving?: boolean;
  sneaking?: boolean;
  dashing?: boolean;
  lootRatio?: number;
  flashHit?: boolean;
  trimColor?: string;
  showPistol?: boolean;
  aimLaserLength?: number;
  aimLaserDanger?: boolean;
}

/**
 * Stylized noir stealth operative with suppressed tactical pistol & laser sight.
 * Authored facing -Z, feet grounded at Y = 0.
 */
export const OperativeModel = forwardRef<THREE.Group, OperativeModelProps>(
  function OperativeModel(
    {
      moving = false,
      sneaking = false,
      dashing = false,
      lootRatio = 0,
      flashHit = false,
      trimColor = THEME.cyanVisor,
      showPistol = true,
      aimLaserLength = 5.5,
      aimLaserDanger = false,
    },
    ref,
  ) {
    const bodyTiltRef = useRef<THREE.Group>(null);
    const leftLegRef = useRef<THREE.Group>(null);
    const rightLegRef = useRef<THREE.Group>(null);
    const leftArmRef = useRef<THREE.Group>(null);
    const rightArmRef = useRef<THREE.Group>(null);
    const scarfRef = useRef<THREE.Mesh>(null);

    useFrame(({clock}) => {
      const t = clock.getElapsedTime();
      const freq = dashing ? 22 : sneaking ? 7 : 12;
      const amp = dashing ? 0.9 : moving ? (sneaking ? 0.32 : 0.62) : 0.04;

      if (leftLegRef.current && rightLegRef.current) {
        leftLegRef.current.rotation.x = Math.sin(t * freq) * amp;
        rightLegRef.current.rotation.x = Math.sin(t * freq + Math.PI) * amp;
      }
      if (leftArmRef.current) {
        leftArmRef.current.rotation.x = Math.sin(t * freq + Math.PI) * amp * 0.85;
      }
      if (rightArmRef.current) {
        rightArmRef.current.rotation.x = showPistol
          ? 1.48 + (moving ? Math.sin(t * freq) * 0.06 : 0)
          : Math.sin(t * freq) * amp * 0.85;
      }
      if (bodyTiltRef.current) {
        const targetPitch = dashing ? -0.95 : sneaking ? -0.28 : moving ? -0.1 : 0;
        const targetY = dashing ? 0.48 : sneaking ? -0.18 : 0;
        bodyTiltRef.current.rotation.x = THREE.MathUtils.lerp(
          bodyTiltRef.current.rotation.x,
          targetPitch,
          0.25,
        );
        bodyTiltRef.current.position.y = THREE.MathUtils.lerp(
          bodyTiltRef.current.position.y,
          targetY,
          0.25,
        );
      }
      if (scarfRef.current) {
        scarfRef.current.rotation.x =
          0.28 +
          (moving || dashing
            ? 0.35 + Math.sin(t * 14) * 0.14
            : Math.sin(t * 3) * 0.04);
      }
    });

    const suitColor = flashHit ? '#ff3b5c' : '#141a26';
    const satchelGlow = lootRatio > 0 ? THEME.goldLoot : '#334155';

    return (
      <group ref={ref}>
        {/* Ground contact halo ring for crisp overhead readability */}
        <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.38, 0.52, 28]} />
          <meshBasicMaterial
            color={dashing ? '#7dd3fc' : sneaking ? '#34d399' : trimColor}
            transparent
            opacity={dashing ? 0.95 : sneaking ? 0.6 : 0.72}
            depthWrite={false}
          />
        </mesh>

        {/* Forward tactical laser sight beam */}
        {showPistol && !dashing && aimLaserLength > 0.4 && (
          <mesh
            position={[0.28, 1.15, -0.58 - aimLaserLength / 2]}
            rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.012, 0.012, aimLaserLength, 6]} />
            <meshBasicMaterial
              color={aimLaserDanger ? '#ff3b5c' : trimColor}
              transparent
              opacity={aimLaserDanger ? 0.75 : 0.38}
              depthWrite={false}
            />
          </mesh>
        )}

        {/* Soft overhead visibility aura */}
        <pointLight
          color={trimColor}
          intensity={10}
          distance={5.5}
          decay={1.4}
          position={[0, 1.85, 0]}
          castShadow={false}
        />

        <group ref={bodyTiltRef}>
          {/* Torso */}
          <mesh position={[0, 1.05, 0]} castShadow>
            <capsuleGeometry args={[0.22, 0.42, 6, 12]} />
            <meshStandardMaterial color={suitColor} roughness={0.58} metalness={0.3} />
          </mesh>

          {/* Tactical chest armor & collar */}
          <mesh position={[0, 1.12, -0.02]}>
            <boxGeometry args={[0.42, 0.14, 0.44]} />
            <meshStandardMaterial color="#2a354b" roughness={0.48} metalness={0.55} />
          </mesh>

          {/* Brass-trimmed loot satchel on back (+Z) */}
          <group position={[0, 1.02, 0.25]}>
            <mesh castShadow>
              <boxGeometry args={[0.32, 0.35, 0.19]} />
              <meshStandardMaterial color="#263044" roughness={0.68} metalness={0.35} />
            </mesh>
            <mesh position={[0, 0.02, 0.1]}>
              <boxGeometry args={[0.24, 0.13, 0.04]} />
              <meshStandardMaterial
                color={satchelGlow}
                emissive={satchelGlow}
                emissiveIntensity={lootRatio > 0 ? 1.3 + lootRatio * 0.8 : 0.12}
                toneMapped={false}
              />
            </mesh>
          </group>

          {/* Head (sleek matte hood/helmet) */}
          <mesh position={[0, 1.56, 0]} castShadow>
            <sphereGeometry args={[0.215, 16, 16]} />
            <meshStandardMaterial color={suitColor} roughness={0.52} metalness={0.22} />
          </mesh>

          {/* Glowing cyan visor goggles facing -Z */}
          <mesh position={[0, 1.56, -0.185]}>
            <boxGeometry args={[0.31, 0.09, 0.095]} />
            <meshStandardMaterial
              color={trimColor}
              emissive={trimColor}
              emissiveIntensity={1.65}
              toneMapped={false}
            />
          </mesh>

          {/* Flowing noir scarf trailing +Z */}
          <mesh ref={scarfRef} position={[0, 1.32, 0.17]}>
            <boxGeometry args={[0.24, 0.42, 0.05]} />
            <meshStandardMaterial color={trimColor} roughness={0.6} />
          </mesh>

          {/* Left Arm */}
          <group ref={leftArmRef} position={[-0.29, 1.25, 0]}>
            <mesh position={[0, -0.25, 0]} castShadow>
              <capsuleGeometry args={[0.06, 0.36, 4, 8]} />
              <meshStandardMaterial color={suitColor} roughness={0.65} />
            </mesh>
          </group>

          {/* Right Arm + Suppressed Tactical Pistol */}
          <group ref={rightArmRef} position={[0.29, 1.25, 0]}>
            <mesh position={[0, -0.24, 0]} castShadow>
              <capsuleGeometry args={[0.06, 0.36, 4, 8]} />
              <meshStandardMaterial color={suitColor} roughness={0.65} />
            </mesh>
            {showPistol && (
              <group position={[0, -0.47, -0.05]} rotation={[-Math.PI / 2, 0, 0]}>
                {/* Pistol grip/receiver */}
                <mesh position={[0, 0.04, 0]} castShadow>
                  <boxGeometry args={[0.07, 0.22, 0.11]} />
                  <meshStandardMaterial color="#334155" metalness={0.8} roughness={0.28} />
                </mesh>
                {/* Cylindrical suppressor barrel */}
                <mesh position={[0, 0.07, -0.2]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                  <cylinderGeometry args={[0.032, 0.036, 0.3, 10]} />
                  <meshStandardMaterial color="#0f172a" metalness={0.85} roughness={0.25} />
                </mesh>
                {/* Laser module under barrel */}
                <mesh position={[0, 0.01, -0.14]}>
                  <boxGeometry args={[0.045, 0.04, 0.09]} />
                  <meshStandardMaterial
                    color={trimColor}
                    emissive={trimColor}
                    emissiveIntensity={1.4}
                    toneMapped={false}
                  />
                </mesh>
              </group>
            )}
          </group>

          {/* Legs grounded so shoe bottom sits at Y = 0 */}
          <group ref={leftLegRef} position={[-0.12, 0.65, 0]}>
            <mesh position={[0, -0.28, 0]} castShadow>
              <capsuleGeometry args={[0.07, 0.4, 4, 8]} />
              <meshStandardMaterial color="#0f172a" roughness={0.7} />
            </mesh>
            <mesh position={[0, -0.59, -0.05]} castShadow>
              <boxGeometry args={[0.14, 0.12, 0.24]} />
              <meshStandardMaterial color="#1e293b" roughness={0.6} />
            </mesh>
          </group>
          <group ref={rightLegRef} position={[0.12, 0.65, 0]}>
            <mesh position={[0, -0.28, 0]} castShadow>
              <capsuleGeometry args={[0.07, 0.4, 4, 8]} />
              <meshStandardMaterial color="#0f172a" roughness={0.7} />
            </mesh>
            <mesh position={[0, -0.59, -0.05]} castShadow>
              <boxGeometry args={[0.14, 0.12, 0.24]} />
              <meshStandardMaterial color="#1e293b" roughness={0.6} />
            </mesh>
          </group>
        </group>
      </group>
    );
  },
);

export interface GuardModelProps {
  alerting?: boolean;
  downed?: boolean;
  exposed?: boolean;
}

/**
 * Broad-shouldered security sentry carrying a high-beam torch.
 * Displays an amber witness ring when watched by another active guard,
 * and collapses non-graphically flat when neutralized.
 */
export const GuardModel = forwardRef<THREE.Group, GuardModelProps>(
  function GuardModel({alerting = false, downed = false, exposed = false}, ref) {
    const leftLegRef = useRef<THREE.Group>(null);
    const rightLegRef = useRef<THREE.Group>(null);
    const lampMatRef = useRef<THREE.MeshStandardMaterial>(null);
    const bodyRef = useRef<THREE.Group>(null);
    const witnessRingRef = useRef<THREE.Mesh>(null);

    const guardColor = useMemo(
      () => (downed ? '#334155' : alerting ? '#991b1b' : THEME.guardArmor),
      [alerting, downed],
    );

    useFrame(({clock}) => {
      const t = clock.getElapsedTime();
      if (!downed) {
        const swing = Math.sin(t * 7.5) * 0.36;
        if (leftLegRef.current && rightLegRef.current) {
          leftLegRef.current.rotation.x = swing;
          rightLegRef.current.rotation.x = -swing;
        }
        if (lampMatRef.current) {
          lampMatRef.current.emissiveIntensity = alerting
            ? 2.2 + Math.sin(t * 24) * 0.6
            : 1.7;
        }
      }
      if (bodyRef.current) {
        const targetRotX = downed ? -Math.PI / 2 : 0;
        const targetY = downed ? 0.22 : 0;
        bodyRef.current.rotation.x = THREE.MathUtils.lerp(
          bodyRef.current.rotation.x,
          targetRotX,
          0.22,
        );
        bodyRef.current.position.y = THREE.MathUtils.lerp(
          bodyRef.current.position.y,
          targetY,
          0.22,
        );
      }
      if (witnessRingRef.current) {
        witnessRingRef.current.visible = !downed && exposed;
        if (!downed && exposed) {
          const pulse = 1 + Math.sin(t * 10) * 0.08;
          witnessRingRef.current.scale.set(pulse, pulse, 1);
        }
      }
    });

    return (
      <group ref={ref}>
        {/* Witness-exposure tactical warning ring (means shooting now = BUSTED!) */}
        <mesh
          ref={witnessRingRef}
          position={[0, 0.04, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          visible={false}>
          <ringGeometry args={[0.56, 0.72, 24]} />
          <meshBasicMaterial
            color="#f97316"
            transparent
            opacity={0.9}
            depthWrite={false}
          />
        </mesh>

        {/* Neutralized floor marker */}
        {downed && (
          <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.45, 0.62, 16]} />
            <meshBasicMaterial
              color="#64748b"
              transparent
              opacity={0.5}
              depthWrite={false}
            />
          </mesh>
        )}

        <group ref={bodyRef}>
          {/* Overhead alert / watched indicator dot */}
          {!downed && (alerting || exposed) && (
            <mesh position={[0, 2.22, 0]}>
              <octahedronGeometry args={[0.14, 0]} />
              <meshBasicMaterial
                color={alerting ? '#ff2b4a' : '#f97316'}
                toneMapped={false}
              />
            </mesh>
          )}

          {/* Broad Armored Torso */}
          <mesh position={[0, 1.08, 0]} castShadow>
            <boxGeometry args={[0.64, 0.74, 0.42]} />
            <meshStandardMaterial color={guardColor} roughness={0.52} metalness={0.38} />
          </mesh>

          {/* Shoulder pads */}
          <mesh position={[-0.37, 1.32, 0]} castShadow>
            <boxGeometry args={[0.18, 0.18, 0.38]} />
            <meshStandardMaterial color="#0f1b30" roughness={0.5} metalness={0.4} />
          </mesh>
          <mesh position={[0.37, 1.32, 0]} castShadow>
            <boxGeometry args={[0.18, 0.18, 0.38]} />
            <meshStandardMaterial color="#0f1b30" roughness={0.5} metalness={0.4} />
          </mesh>

          {/* Brass security badge on chest (-Z) */}
          <mesh position={[-0.14, 1.2, -0.22]}>
            <boxGeometry args={[0.11, 0.13, 0.03]} />
            <meshStandardMaterial
              color={THEME.brassTrim}
              metalness={0.85}
              roughness={0.25}
            />
          </mesh>

          {/* Head & Brimmed Cap */}
          <mesh position={[0, 1.65, 0]} castShadow>
            <sphereGeometry args={[0.21, 14, 14]} />
            <meshStandardMaterial color="#e6be9a" roughness={0.8} />
          </mesh>
          <mesh position={[0, 1.79, 0]} castShadow>
            <cylinderGeometry args={[0.22, 0.24, 0.14, 12]} />
            <meshStandardMaterial color="#0f1b30" roughness={0.55} />
          </mesh>
          <mesh position={[0, 1.74, -0.22]}>
            <boxGeometry args={[0.3, 0.04, 0.2]} />
            <meshStandardMaterial color="#0a1220" roughness={0.45} />
          </mesh>

          {/* Right arm extended forward (-Z) carrying torch */}
          <group position={[0.36, 1.18, -0.18]}>
            <mesh position={[0, 0, -0.14]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.065, 0.075, 0.44, 8]} />
              <meshStandardMaterial color={guardColor} roughness={0.6} />
            </mesh>
            <mesh position={[0, -0.02, -0.44]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.09, 0.06, 0.28, 10]} />
              <meshStandardMaterial color="#334155" metalness={0.75} roughness={0.3} />
            </mesh>
            {!downed && (
              <mesh position={[0, -0.02, -0.59]}>
                <sphereGeometry args={[0.075, 10, 10]} />
                <meshStandardMaterial
                  ref={lampMatRef}
                  color={alerting ? '#ff4444' : THEME.amberTorch}
                  emissive={alerting ? '#ff2244' : THEME.amberTorch}
                  emissiveIntensity={1.7}
                  toneMapped={false}
                />
              </mesh>
            )}
          </group>

          {/* Legs grounded at Y = 0 */}
          <group ref={leftLegRef} position={[-0.15, 0.72, 0]}>
            <mesh position={[0, -0.32, 0]} castShadow>
              <cylinderGeometry args={[0.09, 0.08, 0.62, 8]} />
              <meshStandardMaterial color="#0f172a" roughness={0.75} />
            </mesh>
            <mesh position={[0, -0.66, -0.06]} castShadow>
              <boxGeometry args={[0.18, 0.12, 0.28]} />
              <meshStandardMaterial color="#090d16" roughness={0.6} />
            </mesh>
          </group>
          <group ref={rightLegRef} position={[0.15, 0.72, 0]}>
            <mesh position={[0, -0.32, 0]} castShadow>
              <cylinderGeometry args={[0.09, 0.08, 0.62, 8]} />
              <meshStandardMaterial color="#0f172a" roughness={0.75} />
            </mesh>
            <mesh position={[0, -0.66, -0.06]} castShadow>
              <boxGeometry args={[0.18, 0.12, 0.28]} />
              <meshStandardMaterial color="#090d16" roughness={0.6} />
            </mesh>
          </group>
        </group>
      </group>
    );
  },
);
