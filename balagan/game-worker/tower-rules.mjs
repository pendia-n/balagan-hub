// Deterministic rules shared by the browser and wallet verifier. One unit = one metre.
export const TICK = 1 / 60;
export const platformAt = (index) => ({
	index,
	x: index ? Math.sin(index * 0.85) * 9 : 0,
	z: 18 - index * 76,
	y: index ? Math.sin(index * 0.7) * 4 : 0,
	width: 20,
	depth: 20
});
export const crossingAt = (index) => {
	const a = platformAt(index),
		b = platformAt(index + 1),
		type = ['ladder', 'steps', 'zip', 'wall', 'bounce'][index % 5];
	return {
		a,
		b,
		type,
		start: { x: a.x, z: a.z - 9, y: a.y + 0.15 },
		end: { x: b.x, z: b.z + (type === 'ladder' ? 10.7 : 9), y: b.y + 0.15 }
	};
};
export const newRun = () => ({
	x: 0,
	y: 0.15,
	z: 18,
	vx: 0,
	vy: 0,
	vz: 0,
	grounded: true,
	coyote: 0.12,
	jumpBuffer: 0,
	dashLeft: 0,
	dashCooldown: 0,
	cleared: 0,
	ticks: 0,
	ended: false,
	traversal: null,
	action: 'Run',
	grip: 100,
	slide: 0,
	jumps: 0,
	jumpPressed: false
});
const mix = (a, b, t) => a + (b - a) * t;
export const plankScale = (index, plank) => 2 + (2 * ((index * 7 + plank * 3) % 8)) / 7;
// The bridge has individual horizontal planks and genuine unsupported gaps.
export function routeSurfaces(index) {
	const c = crossingAt(index);
	if (!['steps', 'ladder'].includes(c.type)) return [];
	const bridge = c.type === 'ladder',
		count = 8;
	const surfaces = Array.from({ length: count }, (_, j) => {
		const t = (j + 1) / (count + 1);
		return {
			x: mix(c.start.x, c.end.x, t) + (bridge ? Math.sin(j * 1.7) * 0.65 : 0),
			z: mix(c.start.z, bridge ? bridgeEnd(c).z : c.end.z, t),
			y: bridge
				? mix(c.start.y, bridgeEnd(c).y, t) - 0.15
				: mix(c.start.y, c.end.y, t) + Math.sin(t * Math.PI) * 1.5 - 0.15,
			width: bridge ? 1.65 * plankScale(index, j) : 7,
			depth: bridge ? 0.85 * plankScale(index, j) : 4.5,
			index
		};
	});
	if (bridge) {
		const end = bridgeEnd(c);
		surfaces.push({ x: end.x, z: end.z + 1, y: end.y - 0.15, width: 1.8, depth: 2.7, index });
		const rise = c.b.y + 0.15 - end.y,
			steps = Math.ceil(rise / 0.25);
		for (let j = 0; j <= steps; j++) {
			const at = stairAt(c, end.y + (j * rise) / steps);
			surfaces.push({ ...at, y: at.y - 0.15, width: 1.05, depth: 0.9, index, stair: true });
		}
	}
	return surfaces;
}
export function bridgeEnd(c) {
	return { ...c.end, z: c.b.z + 11.2, y: Math.min(c.a.y, c.b.y) - 8 };
}
export function stairAt(c, y) {
	const bottom = bridgeEnd(c).y,
		t = Math.max(0, Math.min(1, (y - bottom) / (c.b.y + 0.15 - bottom))),
		points = [0, -3, 3, 0],
		flight = Math.min(2, Math.floor(t * 3)),
		f = t * 3 - flight;
	return { x: c.b.x + mix(points[flight], points[flight + 1], f), z: bridgeEnd(c).z, y };
}
// Solid tower facades: landing on the roof is allowed, entering its sides is not.
export function collideWalls(s, previous) {
	const near = Math.max(0, Math.round((18 - s.z) / 76));
	for (let i = Math.max(0, near - 1); i <= near + 1; i++) {
		const roof = platformAt(i);
		if (s.y < roof.y + 4.2 && s.y + 2.35 > roof.y) {
			for (const side of [-1, 1]) {
				const x = roof.x + side * 9.35,
					z = roof.z - 2.5,
					dx = s.x - x,
					dz = s.z - z,
					d = Math.hypot(dx, dz),
					radius = 1.05 + 0.35;
				if (d < radius) {
					s.x = x + (dx / (d || 1)) * radius;
					s.z = z + (dz / (d || 1)) * radius;
					s.vx = s.vz = 0;
				}
			}
		}
		const p = platformAt(i),
			rx = p.width / 2 + 0.35,
			rz = p.depth / 2 + 0.35;
		if (s.y >= p.y + 0.05 || s.y + 2.35 < p.y - 22) continue;
		if (Math.abs(s.x - p.x) >= rx || Math.abs(s.z - p.z) >= rz) continue;
		if (previous.z >= p.z + rz) {
			s.z = p.z + rz;
			s.vz = 0;
		} else if (previous.z <= p.z - rz) {
			s.z = p.z - rz;
			s.vz = 0;
		} else if (previous.x >= p.x + rx) {
			s.x = p.x + rx;
			s.vx = 0;
		} else if (previous.x <= p.x - rx) {
			s.x = p.x - rx;
			s.vx = 0;
		} else {
			const dx = rx - Math.abs(s.x - p.x),
				dz = rz - Math.abs(s.z - p.z);
			if (dx < dz) {
				s.x = p.x + (s.x >= p.x ? rx : -rx);
				s.vx = 0;
			} else {
				s.z = p.z + (s.z >= p.z ? rz : -rz);
				s.vz = 0;
			}
		}
	}
}
export function advance(s, bits) {
	if (s.ended) return s;
	const previous = { x: s.x, y: s.y, z: s.z };
	const jumpEdge = !!(bits & 128) && !s.jumpPressed;
	s.jumpPressed = !!(bits & 128);
	const dt = TICK;
	s.ticks++;
	s.dashCooldown = Math.max(0, s.dashCooldown - dt);
	s.coyote = s.grounded ? 0.14 : Math.max(0, s.coyote - dt);
	s.jumpBuffer = jumpEdge ? 0.16 : Math.max(0, s.jumpBuffer - dt);
	s.slide = bits & 256 ? 0.35 : Math.max(0, s.slide - dt);
	const forward = (bits & 4 ? 1 : 0) - (bits & 8 ? 1 : 0),
		sx = (bits & 2 ? 1 : 0) - (bits & 1 ? 1 : 0),
		c = crossingAt(s.cleared);
	if (s.traversal) {
		const t = s.traversal;
		if (t.phase === 'approach') {
			const end = bridgeEnd(c),
				dx = end.x - s.x,
				dz = end.z - s.z,
				d = Math.hypot(dx, dz),
				step = 3.5 * dt;
			if (d <= step) {
				s.x = end.x;
				s.z = end.z;
				t.phase = 'climb';
			} else {
				s.x += (dx / d) * step;
				s.z += (dz / d) * step;
			}
			s.y += Math.max(-step, Math.min(step, end.y - s.y));
			s.action = 'Approach exterior stairs';
			return s;
		}
		if (t.phase === 'climb') {
			if (forward > 0 || bits & 512) {
				s.y = Math.min(c.b.y + 0.15, s.y + 3.5 * dt);
				s.action = 'Climb exterior stairs';
				if (t.type === 'ladder') {
					const at = stairAt(c, s.y);
					s.x = at.x;
					s.z = at.z;
				}
				if (s.y >= c.b.y + 0.15) {
					t.phase = 'mantle';
					s.action = 'Mantle';
				}
			}
			return s;
		}
		if (t.phase === 'mantle') {
			s.action = 'Mantle';
			s.z = Math.max(c.b.z + 8, s.z - 3.5 * dt);
			s.x = c.b.x;
			if (s.z <= c.b.z + 8) {
				s.grounded = true;
				s.jumps = 0;
				s.cleared++;
				s.traversal = null;
				s.grip = 100;
			}
			return s;
		}
		const length = Math.hypot(c.end.x - c.start.x, c.end.z - c.start.z),
			speed = t.type === 'zip' ? 16 : t.type === 'wall' ? 12 : t.type === 'bounce' ? 18 : 5.5;
		if (t.type === 'wall') {
			s.grip = Math.max(0, s.grip - dt * 10);
			if (!s.grip) {
				s.traversal = null;
				s.vy = -5;
				s.action = 'Grip lost';
				return s;
			}
		}
		t.progress = Math.max(0, Math.min(1, t.progress + ((forward * speed) / length) * dt));
		s.x = mix(c.start.x, c.end.x, t.progress);
		s.z = mix(c.start.z, c.end.z, t.progress);
		const midY = c.b.y - 11;
		s.y =
			t.type === 'ladder'
				? mix(c.start.y, midY, t.progress)
				: mix(c.start.y, c.end.y, t.progress) +
					(t.type === 'bounce'
						? Math.sin(t.progress * Math.PI) * 13
						: t.type === 'zip'
							? 0
							: Math.sin(t.progress * Math.PI) * 1.5);
		s.action =
			t.type === 'ladder'
				? 'Ladder bridge'
				: t.type === 'zip'
					? 'Zipline'
					: t.type === 'wall'
						? 'Wall-run'
						: 'Bounce';
		s.vx = s.vz = s.vy = 0;
		s.grounded = false;
		collideWalls(s, previous);
		if (t.progress >= 1) {
			if (t.type === 'ladder') {
				t.phase = 'climb';
				s.action = 'Climb';
			} else {
				s.x = c.b.x;
				s.z = c.b.z + 8;
				s.y = c.b.y + 0.15;
				s.cleared++;
				s.grounded = true;
				s.traversal = null;
				s.grip = 100;
			}
		}
		return s;
	}
	// Interact at a route entrance. Long crossings have authored traversals, never impossible jumps.
	if (
		!['steps', 'ladder'].includes(c.type) &&
		Math.abs(s.x - c.start.x) < 4 &&
		Math.abs(s.z - c.start.z) < 3 &&
		forward > 0 &&
		bits & (512 | 128 | 64)
	) {
		s.traversal = { type: c.type, progress: 0, phase: 'cross' };
		s.action = 'Traverse';
		return s;
	}
	const speed = s.slide ? 12 : bits & 16 ? 11 : 8.2,
		len = Math.max(1, Math.hypot(sx, forward));
	if (bits & 64 && s.dashCooldown <= 0) {
		s.dashLeft = 0.16;
		s.dashCooldown = 0.9;
		s.vz = -22;
		s.vy = Math.max(0, s.vy);
	}
	if (s.jumpBuffer > 0 && (s.coyote > 0 || (jumpEdge && (s.jumps || 0) < 3))) {
		if (s.coyote > 0) s.jumps = 0;
		s.jumps = (s.jumps || 0) + 1;
		s.vy = 11.5;
		s.grounded = false;
		s.coyote = 0;
		s.jumpBuffer = 0;
		s.action = ['', 'Jump', 'Double jump', 'Triple jump'][s.jumps];
	}
	if (s.dashLeft > 0) {
		s.dashLeft -= dt;
		s.vy = Math.max(s.vy, 0);
	} else {
		const rate = 1 - Math.exp(-10 * (s.grounded ? 1 : 0.6) * dt);
		s.vx += ((sx / len) * speed - s.vx) * rate;
		s.vz += ((-forward / len) * speed - s.vz) * rate;
		s.vy = Math.max(-40, s.vy - (s.vy > 0 && !(bits & 32) ? 58 : 30) * dt);
	}
	const prevY = s.y,
		wasGrounded = s.grounded;
	s.x += s.vx * dt;
	s.y += s.vy * dt;
	s.z += s.vz * dt;
	s.grounded = false;
	const near = Math.max(0, Math.round((18 - s.z) / 76));
	const surfaces = [];
	for (let i = Math.max(0, near - 1); i <= near + 1; i++)
		surfaces.push(platformAt(i), ...routeSurfaces(i));
	for (const p of surfaces.sort((a, b) => b.y - a.y)) {
		const overlap =
			Math.abs(s.x - p.x) <= p.width / 2 + (p.width < 2 ? 0.08 : 0.24) &&
			Math.abs(s.z - p.z) <= p.depth / 2 + (p.width < 2 ? 0.08 : 0.24);
		if (
			overlap &&
			(prevY >= p.y + 0.05 ||
				(p.stair && wasGrounded && p.y + 0.15 - prevY <= 0.29 && p.y + 0.15 - prevY >= -0.05)) &&
			s.y <= p.y + 0.15 &&
			s.vy <= 0
		) {
			const fall = s.vy;
			s.y = p.y + 0.15;
			s.vy = 0;
			s.grounded = true;
			s.jumps = 0;
			if (p.depth === 20) s.cleared = Math.max(s.cleared, p.index);
			s.action = p.stair
				? 'Balance on exterior stairs'
				: fall < -10
					? 'Roll'
					: s.slide
						? 'Slide'
						: 'Run';
			break;
		}
	}
	collideWalls(s, previous);
	// Catch the next roof lip after a short landing, rather than fall through solid edges.
	const next = platformAt(s.cleared + 1);
	if (
		!s.grounded &&
		s.vy < 0 &&
		s.y > next.y - 2.8 &&
		s.y < next.y + 0.15 &&
		Math.abs(s.x - next.x) < next.width / 2 + 0.6 &&
		Math.abs(s.z - next.z) < next.depth / 2 + 0.8
	) {
		s.traversal = { type: 'ledge', phase: 'climb', progress: 1 };
		s.action = 'Ledge catch';
		s.grip = 80;
		return s;
	}
	// Low roof obstacles: jump vaults them, slide clears the overhead beam.
	const roof = platformAt(s.cleared);
	if (
		Math.abs(s.x - roof.x) < 2.4 &&
		s.z < roof.z - 1 &&
		s.z > roof.z - 3 &&
		s.y < roof.y + 1 &&
		forward > 0
	) {
		if (s.jumpBuffer > 0 || bits & 32) {
			s.vy = Math.max(s.vy, 6);
			s.action = 'Vault';
		} else {
			s.z = roof.z - 1;
			s.vz = 0;
			s.action = 'Jump to vault';
		}
	}
	if (
		Math.abs(s.x - roof.x) < 3 &&
		s.z < roof.z - 5 &&
		s.z > roof.z - 6.5 &&
		s.y - roof.y < 2.35 &&
		!s.slide
	) {
		s.z = roof.z - 5;
		s.vz = 0;
		s.action = 'Slide under beam';
	}
	s.grip = Math.min(100, s.grip + dt * 5);
	if (s.y < Math.min(roof.y, next.y) - 25) s.ended = true;
	return s;
}
