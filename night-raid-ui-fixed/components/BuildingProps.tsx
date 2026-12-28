import {useFrame} from '@react-three/fiber';
import React, {useRef} from 'react';
import {THEME} from '../constants';
import type {BuildingThemeId} from '../types';

/** Blinking server rack used in Cyber Tower perimeter. */
function ServerRack({
  position,
  rotationY = 0,
  ledColor = '#22d3ee',
}: {
  position: [number, number, number];
  rotationY?: number;
  ledColor?: string;
}) {
  const ledRef = useRef<any>(null);
  useFrame(({clock}) => {
    if (ledRef.current) {
      ledRef.current.opacity =
        0.6 + 0.4 * Math.sin(clock.getElapsedTime() * 5 + position[0]);
    }
  });

  return (
    <group position={position} rotation={[0, rotationY, 0]}>
      <mesh position={[0, 1.5, 0]} castShadow>
        <boxGeometry args={[1.4, 3.0, 0.72]} />
        <meshStandardMaterial color="#181636" metalness={0.7} roughness={0.32} />
      </mesh>
      <mesh position={[0, 2.35, 0.37]}>
        <boxGeometry args={[1.05, 0.14, 0.03]} />
        <meshBasicMaterial
          ref={ledRef}
          color={ledColor}
          transparent
          opacity={0.8}
          toneMapped={false}
        />
      </mesh>
      <mesh position={[0, 1.75, 0.37]}>
        <boxGeometry args={[1.05, 0.09, 0.03]} />
        <meshBasicMaterial color="#a78bfa" transparent opacity={0.75} />
      </mesh>
      <mesh position={[0, 1.15, 0.37]}>
        <boxGeometry args={[1.05, 0.09, 0.03]} />
        <meshBasicMaterial color="#22d3ee" transparent opacity={0.65} />
      </mesh>
    </group>
  );
}

/**
 * Distinct procedural building exteriors & perimeter architecture surrounding
 * each vault so every stage unmistakably feels like a different landmark.
 */
export function BuildingExterior({
  themeId,
  vaultWidth,
  vaultDepth,
}: {
  themeId: BuildingThemeId;
  vaultWidth: number;
  vaultDepth: number;
}) {
  const hw = vaultWidth / 2;
  const hd = vaultDepth / 2;

  if (themeId === 'bank') {
    // ART-DECO BANK: Fluted marble columns, brass globes, manicured lobby planters
    return (
      <group>
        {[-1, 1].map((sx) =>
          [-1, 1].map((sz) => (
            <group
              key={`bank-col-${sx}-${sz}`}
              position={[sx * (hw + 2.1), 0, sz * (hd + 1.9)]}>
              <mesh position={[0, 0.25, 0]} castShadow>
                <boxGeometry args={[1.4, 0.5, 1.4]} />
                <meshStandardMaterial color="#3b2c20" roughness={0.5} metalness={0.3} />
              </mesh>
              <mesh position={[0, 2.2, 0]} castShadow>
                <cylinderGeometry args={[0.52, 0.58, 3.6, 16]} />
                <meshStandardMaterial color="#d6c4a8" roughness={0.42} metalness={0.12} />
              </mesh>
              <mesh position={[0, 4.12, 0]}>
                <boxGeometry args={[1.3, 0.3, 1.3]} />
                <meshStandardMaterial color={THEME.brassTrim} metalness={0.85} roughness={0.28} />
              </mesh>
              <mesh position={[0, 4.55, 0]}>
                <sphereGeometry args={[0.28, 12, 12]} />
                <meshStandardMaterial
                  color="#fde68a"
                  emissive="#fbbf24"
                  emissiveIntensity={1.25}
                  toneMapped={false}
                />
              </mesh>
            </group>
          )),
        )}
        {/* Flanking gilded bank planter boxes */}
        {[-6, 6].map((z) => (
          <React.Fragment key={`bank-planter-${z}`}>
            {[-1, 1].map((sx) => (
              <group key={sx} position={[sx * (hw + 2.2), 0, z]}>
                <mesh position={[0, 0.45, 0]} castShadow>
                  <boxGeometry args={[1.2, 0.9, 2.2]} />
                  <meshStandardMaterial color="#4a3525" roughness={0.55} metalness={0.25} />
                </mesh>
                <mesh position={[0, 0.92, 0]}>
                  <boxGeometry args={[1.26, 0.08, 2.26]} />
                  <meshStandardMaterial color={THEME.brassTrim} metalness={0.8} roughness={0.3} />
                </mesh>
                <mesh position={[0, 1.38, -0.45]} castShadow>
                  <sphereGeometry args={[0.55, 10, 10]} />
                  <meshStandardMaterial color="#1f4d3a" roughness={0.8} />
                </mesh>
                <mesh position={[0, 1.3, 0.5]} castShadow>
                  <sphereGeometry args={[0.48, 10, 10]} />
                  <meshStandardMaterial color="#275e46" roughness={0.8} />
                </mesh>
              </group>
            ))}
          </React.Fragment>
        ))}
      </group>
    );
  }

  if (themeId === 'museum') {
    // GLASS MUSEUM: Sleek gallery sculptures, alabaster arches & velvet stanchion ropes
    return (
      <group>
        {[-1, 1].map((sx) =>
          [-1, 1].map((sz) => (
            <group
              key={`mus-ped-${sx}-${sz}`}
              position={[sx * (hw + 2.2), 0, sz * (hd + 1.9)]}>
              <mesh position={[0, 0.85, 0]} castShadow>
                <boxGeometry args={[1.25, 1.7, 1.25]} />
                <meshStandardMaterial color="#cbd5e1" roughness={0.35} metalness={0.18} />
              </mesh>
              {/* Modern abstract glass sculpture */}
              <mesh position={[0, 2.55, 0]} rotation={[0.4, 0.7, 0.2]} castShadow>
                <torusKnotGeometry args={[0.42, 0.12, 32, 8]} />
                <meshStandardMaterial
                  color="#67e8f9"
                  emissive="#0ea5e9"
                  emissiveIntensity={0.65}
                  metalness={0.6}
                  roughness={0.15}
                />
              </mesh>
            </group>
          )),
        )}
        {/* Flanking frosted-glass light pylons */}
        {[-6, 0, 6].map((z) => (
          <React.Fragment key={`mus-pylon-${z}`}>
            {[-1, 1].map((sx) => (
              <group key={sx} position={[sx * (hw + 2.2), 0, z]}>
                <mesh position={[0, 1.4, 0]} castShadow>
                  <cylinderGeometry args={[0.28, 0.34, 2.8, 12]} />
                  <meshStandardMaterial color="#94a3b8" metalness={0.7} roughness={0.25} />
                </mesh>
                <mesh position={[0, 2.95, 0]}>
                  <boxGeometry args={[0.62, 0.4, 0.62]} />
                  <meshStandardMaterial
                    color="#bae6fd"
                    emissive="#7dd3fc"
                    emissiveIntensity={1.15}
                    toneMapped={false}
                  />
                </mesh>
              </group>
            ))}
          </React.Fragment>
        ))}
      </group>
    );
  }

  if (themeId === 'bunker') {
    // BULLION BUNKER: Heavy steel cooling towers, hazard beacons & stacked gold bullion pallets
    return (
      <group>
        {[-1, 1].map((sx) =>
          [-1, 1].map((sz) => (
            <group
              key={`bunk-tower-${sx}-${sz}`}
              position={[sx * (hw + 2.5), 0, sz * (hd + 2.1)]}>
              <mesh position={[0, 2.1, 0]} castShadow>
                <cylinderGeometry args={[0.72, 1.05, 4.2, 8]} />
                <meshStandardMaterial color="#3f3833" roughness={0.72} metalness={0.5} />
              </mesh>
              <mesh position={[0, 3.2, 0]}>
                <torusGeometry args={[0.85, 0.09, 8, 16]} />
                <meshStandardMaterial color="#d97706" metalness={0.6} roughness={0.4} />
              </mesh>
              <mesh position={[0, 4.35, 0]}>
                <sphereGeometry args={[0.26, 10, 10]} />
                <meshStandardMaterial
                  color="#fb923c"
                  emissive="#f97316"
                  emissiveIntensity={1.45}
                  toneMapped={false}
                />
              </mesh>
            </group>
          )),
        )}
        {/* Bullion gold bar pallets flanking the bunker apron */}
        {[-5.5, 5.5].map((z) => (
          <React.Fragment key={`bunk-pallet-${z}`}>
            {[-1, 1].map((sx) => (
              <group key={sx} position={[sx * (hw + 2.4), 0, z]}>
                <mesh position={[0, 0.16, 0]} castShadow>
                  <boxGeometry args={[1.5, 0.32, 2.2]} />
                  <meshStandardMaterial color="#451a03" roughness={0.85} />
                </mesh>
                {[-0.4, 0.4].map((ox) =>
                  [-0.6, 0, 0.6].map((oz) => (
                    <mesh key={`${ox}-${oz}`} position={[ox * 0.85, 0.46, oz]} castShadow>
                      <boxGeometry args={[0.52, 0.28, 0.42]} />
                      <meshStandardMaterial
                        color={THEME.goldLoot}
                        metalness={0.9}
                        roughness={0.22}
                      />
                    </mesh>
                  )),
                )}
              </group>
            ))}
          </React.Fragment>
        ))}
      </group>
    );
  }

  // CYBER TOWER: Sleek server banks & illuminated penthouse skyline spires
  return (
    <group>
      <ServerRack position={[-hw - 2.2, 0, -6]} rotationY={Math.PI / 2} ledColor="#22d3ee" />
      <ServerRack position={[-hw - 2.2, 0, 2]} rotationY={Math.PI / 2} ledColor="#a78bfa" />
      <ServerRack position={[hw + 2.2, 0, -6]} rotationY={-Math.PI / 2} ledColor="#a78bfa" />
      <ServerRack position={[hw + 2.2, 0, 2]} rotationY={-Math.PI / 2} ledColor="#22d3ee" />
      {[-1, 1].map((sx) =>
        [-1, 1].map((sz) => (
          <group
            key={`tower-spire-${sx}-${sz}`}
            position={[sx * (hw + 2.3), 0, sz * (hd + 2.0)]}>
            <mesh position={[0, 2.4, 0]} castShadow>
              <boxGeometry args={[0.85, 4.8, 0.85]} />
              <meshStandardMaterial color="#1a173d" metalness={0.75} roughness={0.28} />
            </mesh>
            <mesh position={[0, 5.1, 0]}>
              <octahedronGeometry args={[0.32, 0]} />
              <meshStandardMaterial
                color="#a78bfa"
                emissive="#8b5cf6"
                emissiveIntensity={1.55}
                toneMapped={false}
              />
            </mesh>
          </group>
        )),
      )}
    </group>
  );
}
