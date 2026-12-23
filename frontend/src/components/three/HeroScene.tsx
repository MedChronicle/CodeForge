import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Float, Line, PresentationControls, Stars, useCursor } from '@react-three/drei';
import * as THREE from 'three';
import { cn } from '../../lib/utils';

type Vec3 = [number, number, number];

const VIOLET = '#8b5cf6';
const CYAN = '#22d3ee';
const GREEN = '#34d399';

// Edit these two lists to change the shape of the graph.
const NODES: { position: Vec3; color: string; scale?: number }[] = [
  { position: [-2.4, 1.4, 0], color: VIOLET, scale: 1.35 }, // 0
  { position: [-1.2, 0.55, 0], color: CYAN }, // 1
  { position: [-3.6, 0.55, 0], color: VIOLET }, // 2
  { position: [-0.25, -0.35, 0], color: CYAN }, // 3
  { position: [-2.1, -0.35, 0], color: VIOLET }, // 4
  { position: [-4.4, -0.35, 0], color: CYAN }, // 5
  { position: [-3.1, -1.2, 0], color: VIOLET }, // 6
  { position: [1.2, 1.05, 0.3], color: GREEN, scale: 0.72 }, // 7
  { position: [2, 0.6, 0.15], color: GREEN, scale: 0.72 }, // 8
  { position: [2.8, 0.2, 0], color: GREEN, scale: 0.72 }, // 9
  { position: [3.6, -0.2, -0.1], color: GREEN, scale: 0.72 }, // 10
  { position: [4.4, -0.6, -0.2], color: GREEN, scale: 0.72 }, // 11
];

const EDGES: [from: number, to: number, color: string][] = [
  [0, 1, VIOLET], [0, 2, CYAN], [1, 3, VIOLET], [1, 4, CYAN], [2, 5, CYAN], [4, 6, GREEN],
  [3, 7, CYAN], // links the tree to the chain
  [7, 8, GREEN], [8, 9, GREEN], [9, 10, GREEN], [10, 11, GREEN],
];

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(query).matches,
  );
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}

function DataNode({
  position,
  color,
  scale = 1,
  active,
  onHover,
}: {
  position: Vec3;
  color: string;
  scale?: number;
  active: boolean;
  onHover: (hovering: boolean) => void;
}) {
  const ref = useRef<THREE.Mesh>(null);
  useCursor(active);

  useFrame((_, delta) => {
    const mesh = ref.current;
    if (!mesh) return;
    const target = scale * (active ? 1.5 : 1);
    mesh.scale.setScalar(THREE.MathUtils.damp(mesh.scale.x, target, 10, delta));
  });

  return (
    <mesh
      ref={ref}
      position={position}
      scale={scale}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(true);
      }}
      onPointerOut={() => onHover(false)}
    >
      <sphereGeometry args={[0.18, 24, 24]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={active ? 3.5 : 1.8} toneMapped={false} />
    </mesh>
  );
}

/** A small light that travels along an edge. */
function Pulse({ from, to, color, offset }: { from: Vec3; to: Vec3; color: string; offset: number }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    const mesh = ref.current;
    if (!mesh) return;
    const t = (clock.elapsedTime * 0.45 + offset) % 1;
    mesh.position.set(
      THREE.MathUtils.lerp(from[0], to[0], t),
      THREE.MathUtils.lerp(from[1], to[1], t),
      THREE.MathUtils.lerp(from[2], to[2], t),
    );
    mesh.scale.setScalar(Math.sin(t * Math.PI)); // fades in and out at the ends
  });
  return (
    <mesh ref={ref} raycast={() => null}>
      <sphereGeometry args={[0.055, 10, 10]} />
      <meshBasicMaterial color={color} toneMapped={false} />
    </mesh>
  );
}

function ForgeGraph() {
  const [hovered, setHovered] = useState<number | null>(null);

  return (
    <group>
      {EDGES.map(([from, to, color], i) => {
        const lit = hovered === from || hovered === to;
        const a = NODES[from].position;
        const b = NODES[to].position;
        return (
          <group key={`${from}-${to}`}>
            <Line points={[a, b]} color={color} lineWidth={lit ? 2.5 : 1} transparent opacity={lit ? 1 : 0.55} />
            <Pulse from={a} to={b} color={color} offset={(i * 0.17) % 1} />
          </group>
        );
      })}
      {NODES.map((node, i) => (
        <DataNode key={i} {...node} active={hovered === i} onHover={(on) => setHovered(on ? i : null)} />
      ))}
    </group>
  );
}

/** Shrinks the scene to fit narrow containers and tilts it toward the pointer. */
function Stage({ children }: { children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const width = useThree((state) => state.viewport.width);
  const fit = Math.min(1, width / 10);

  useFrame(({ pointer }, delta) => {
    const group = ref.current;
    if (!group) return;
    group.rotation.y = THREE.MathUtils.damp(group.rotation.y, pointer.x * 0.2, 3, delta);
    group.rotation.x = THREE.MathUtils.damp(group.rotation.x, -pointer.y * 0.12, 3, delta);
  });

  return (
    <group ref={ref} scale={fit}>
      {children}
    </group>
  );
}

function StaticHero({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn('relative h-full min-h-[360px] overflow-hidden rounded-[2rem] bg-mesh', className)}>
      <div className="absolute inset-8 rounded-full border border-violet/30 shadow-neon" />
      <div className="absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-3xl bg-violet/30 shadow-neon" />
    </div>
  );
}

export function HeroScene({ className }: { className?: string }) {
  const useStatic = useMediaQuery('(prefers-reduced-motion: reduce), (max-width: 699px)');
  const container = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);

  // Stop rendering while the hero is scrolled out of view.
  useEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(element);
    return () => observer.disconnect();
  }, [useStatic]);

  if (useStatic) return <StaticHero className={className} />;

  return (
    <div
      ref={container}
      aria-hidden="true"
      className={cn('h-full min-h-[360px] overflow-hidden rounded-[2rem] bg-mesh', className)}
    >
      <Canvas
        frameloop={visible ? 'always' : 'never'}
        camera={{ position: [0, 0, 8], fov: 48 }}
        dpr={[1, 1.6]}
        gl={{ antialias: true, alpha: true }}
      >
        <Suspense fallback={null}>
          <ambientLight intensity={0.4} />
          <pointLight position={[2, 2, 5]} intensity={20} color={VIOLET} />
          <pointLight position={[-3, -2, 2]} intensity={15} color={CYAN} />
          <Stars radius={16} depth={12} count={500} factor={1.8} saturation={0} fade speed={0.3} />
          {/* Drag to rotate; it springs back on release. */}
          <PresentationControls global snap polar={[-0.3, 0.3]} azimuth={[-0.6, 0.6]}>
            <Float speed={1.2} rotationIntensity={0.15} floatIntensity={0.6}>
              <Stage>
                <ForgeGraph />
              </Stage>
            </Float>
          </PresentationControls>
        </Suspense>
      </Canvas>
    </div>
  );
}
