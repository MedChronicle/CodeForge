import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Float, Html, Line, OrbitControls, Stars, useCursor } from '@react-three/drei';
import type { Mesh } from 'three';
import type { Topic } from '../../types/api';
import { cn } from '../../lib/utils';

const MAX_TOPICS = 12;

const levels = {
  strong: { label: 'Strong', color: '#34d399' },
  learning: { label: 'Learning', color: '#fbbf24' },
  weak: { label: 'Needs work', color: '#fb7185' },
} as const;

const levelOf = (mastery: number) =>
  mastery > 0.7 ? levels.strong : mastery > 0.4 ? levels.learning : levels.weak;

interface Skill {
  topic: string;
  mastery: number;
}

interface Point extends Skill {
  position: [number, number, number];
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduced;
}

function Star({
  point,
  active,
  reducedMotion,
  onHover,
  onSelect,
}: {
  point: Point;
  active: boolean;
  reducedMotion: boolean;
  onHover: (topic: string | null) => void;
  onSelect: (topic: string) => void;
}) {
  const mesh = useRef<Mesh>(null);
  const [hovered, setHovered] = useState(false);
  useCursor(hovered);

  const size = 0.18 + point.mastery * 0.4;
  const { color } = levelOf(point.mastery);

  useFrame(({ clock }, delta) => {
    if (!mesh.current) return;
    const pulse = active && !reducedMotion ? Math.sin(clock.elapsedTime * 4) * 0.06 : 0;
    const target = size * (active ? 1.35 + pulse : 1);
    const next = mesh.current.scale.x + (target - mesh.current.scale.x) * Math.min(1, delta * 10);
    mesh.current.scale.setScalar(next);
  });

  return (
    <group position={point.position}>
      <mesh
        ref={mesh}
        scale={size}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          onHover(point.topic);
        }}
        onPointerOut={() => {
          setHovered(false);
          onHover(null);
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (e.delta < 5) onSelect(point.topic); // ignore drags
        }}
      >
        <sphereGeometry args={[1, 32, 32]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={active ? 1.4 : 0.7} toneMapped={false} />
      </mesh>

      {/* Soft halo. It ignores the pointer so it can't block clicks. */}
      <mesh scale={size * (active ? 2.3 : 1.7)} raycast={() => null}>
        <sphereGeometry args={[1, 24, 24]} />
        <meshBasicMaterial color={color} transparent opacity={0.12} depthWrite={false} />
      </mesh>

      {active && (
        <Html center position={[0, size + 0.35, 0]} style={{ pointerEvents: 'none' }}>
          <div className="whitespace-nowrap rounded-lg border border-white/10 bg-slate-900/90 px-2.5 py-1.5 text-xs text-white">
            <strong>{point.topic}</strong> · {Math.round(point.mastery * 100)}%
          </div>
        </Html>
      )}
    </group>
  );
}

export function SkillConstellation({
  topics,
  onSelectTopic,
  className,
}: {
  topics: Skill[] | Topic[];
  onSelectTopic?: (topic: string) => void;
  className?: string;
}) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const reducedMotion = useReducedMotion();

  const points = useMemo<Point[]>(() => {
    // Merge both input shapes and drop duplicate names.
    const unique = new Map<string, number>();
    for (const item of topics) {
      const raw = item as { topic?: string; name?: string; mastery?: number };
      const name = raw.topic ?? raw.name;
      const mastery = Number(raw.mastery ?? 0);
      if (name) unique.set(name, Number.isFinite(mastery) ? Math.max(0, Math.min(1, mastery)) : 0);
    }
    const list = [...unique].slice(0, MAX_TOPICS);
    return list.map(([topic, mastery], i) => {
      const angle = (i / list.length) * Math.PI * 2;
      const radius = 1.8 + (i % 3) * 0.5;
      return { topic, mastery, position: [Math.cos(angle) * radius, Math.sin(angle) * radius, (i % 2) * 0.35] };
    });
  }, [topics]);

  const activeTopic = points.find((p) => p.topic === (hovered ?? selected))?.topic;

  function select(topic: string) {
    setSelected(topic);
    onSelectTopic?.(topic);
  }

  if (points.length === 0) {
    return (
      <div className={cn('grid h-64 place-items-center rounded-2xl bg-mesh text-sm text-slate-400', className)}>
        No topics yet
      </div>
    );
  }

  const ring = points.map((p) => p.position);

  return (
    <div className={cn('relative h-64 overflow-hidden rounded-2xl bg-mesh', className)}>
      <Canvas camera={{ position: [0, 0, 7], fov: 50 }} dpr={[1, 2]} onPointerMissed={() => setSelected(null)}>
        <ambientLight intensity={0.5} />
        <pointLight position={[3, 2, 4]} color="#8b5cf6" intensity={16} />
        <Stars radius={30} depth={20} count={600} factor={2} fade speed={reducedMotion ? 0 : 0.5} />
        <Float speed={reducedMotion || activeTopic ? 0 : 1} floatIntensity={0.6}>
          <group scale={0.85} position={[0, 0.25, 0]}>
            {ring.length > 1 && (
              <Line
                points={ring.length > 2 ? [...ring, ring[0]] : ring}
                color="#8b5cf6"
                transparent
                opacity={0.3}
                lineWidth={0.8}
              />
            )}
            {points.map((point) => (
              <Star
                key={point.topic}
                point={point}
                active={point.topic === activeTopic}
                reducedMotion={reducedMotion}
                onHover={setHovered}
                onSelect={select}
              />
            ))}
          </group>
        </Float>
        <OrbitControls
          enableZoom={false}
          enablePan={false}
          autoRotate={!reducedMotion && !activeTopic}
          autoRotateSpeed={0.5}
        />
      </Canvas>

      {/* Keyboard and screen reader access to every topic. */}
      <ul className="absolute inset-x-0 bottom-0 flex gap-1.5 overflow-x-auto p-2" aria-label="Topics">
        {points.map((p) => (
          <li key={p.topic} className="shrink-0">
            <button
              type="button"
              aria-pressed={selected === p.topic}
              aria-label={`${p.topic}: ${Math.round(p.mastery * 100)}% mastery, ${levelOf(p.mastery).label}`}
              onClick={() => select(p.topic)}
              className={cn(
                'flex items-center gap-1.5 rounded-full border border-white/10 bg-slate-900/70 px-2.5 py-1 text-[11px] text-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan/70',
                selected === p.topic && 'border-white/40 text-white',
              )}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: levelOf(p.mastery).color }} />
              {p.topic}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
