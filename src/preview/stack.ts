// What is over what. An object goes past the others one at a time, and as few levels as possible are written.

export interface Layer {
  /** The level that is written, or 0. */
  z: number;
  /** Placed by hand: on the same level, it is over what is in the flow. */
  free: boolean;
  /** Its level cannot change: the title. */
  fixed?: boolean;
}

const compare = (a: Layer & { rank: number }, b: Layer & { rank: number }): number => a.z - b.z || Number(a.free) - Number(b.free) || a.rank - b.rank;

type Ranked = Layer & { rank: number };

/** The first of `others` past this object on this side, and the one after it. The texts and the pictures of the flow do not overlap one another: an object placed by hand goes past all of them at once. */
function nearest(all: Ranked[], mine: number, others: number[], way: 1 | -1): Ranked[] {
  const order = (a: Ranked, b: Ranked) => way * compare(a, b);
  const me = all[mine]!;
  const ways = others.map((one) => all[one]!).filter((one) => order(one, me) > 0).sort(order);
  const isSame = (one: Ranked) => me.free && !one.free && !ways[0]!.free && one.z === ways[0]!.z;
  return ways.filter((one, k) => !isSame(one) || !ways[k + 1] || !isSame(ways[k + 1]!));
}

const ranked = (layers: Layer[]): Ranked[] => layers.map((layer, rank) => ({ ...layer, rank }));

/** Among `others`, the object that this one goes past. The layers are in the order of the text. */
export const nextTo = (layers: Layer[], mine: number, others: number[], way: 1 | -1): number | undefined => nearest(ranked(layers), mine, others, way)[0]?.rank;

/** The levels to write so that this object goes past the next one of `others`. The rest looks the same: `meet` says which objects overlap. */
export function pass(layers: Layer[], mine: number, others: number[], way: 1 | -1, meet: (a: number, b: number) => boolean): Map<number, number> | undefined {
  const all = ranked(layers);
  const me = all[mine]!;
  const [next, after] = nearest(all, mine, others, way);
  if (!next) return undefined;
  const order = (a: Ranked, b: Ranked) => way * compare(a, b);

  // The simplest level between the two.
  const most = Math.max(...all.map((one) => Math.abs(one.z))) + 1;
  for (let far = 0; far <= most; far++) {
    for (const z of far ? [far, -far] : [0]) if (order({ ...me, z }, next) > 0 && (!after || order({ ...me, z }, after) < 0)) return new Map([[mine, z]]);
  }

  // There is none: some of the others move too, as few as possible. Each one stays past those that it was past.
  const push = (from: Ranked | undefined, to: 1 | -1, first: Ranked): Map<number, number> => {
    const order = (a: Ranked, b: Ranked) => to * compare(a, b);
    const past = (one: Ranked, last: Ranked) => ({ ...one, z: [one.z, last.z, last.z + to].find((z) => order({ ...one, z }, last) > 0)! });
    const placed = [from ? past(me, from) : me];
    for (const one of all.filter((one) => one !== me && !one.fixed && order(one, first) >= 0).sort(order)) {
      const before = placed.filter((other) => (other.rank === mine ? others.includes(one.rank) : meet(one.rank, other.rank))).sort(order).at(-1);
      placed.push(before ? past(one, before) : one);
    }
    return new Map(placed.filter((one) => one.z !== all[one.rank]!.z).map((one) => [one.rank, one.z]));
  };
  const levelsWith = (moved: Map<number, number>) => all.map((one) => ({ ...one, z: moved.get(one.rank) ?? one.z }));
  /** What cannot move, and is not where it should be. */
  const wrong = (moved: Map<number, number>) => {
    const now = levelsWith(moved);
    const isRight = (k: number, one: Ranked) => {
      if (k === mine) return !others.includes(one.rank) || order(now[mine]!, now[one.rank]!) > 0 === order(one, next) <= 0;
      return !meet(k, one.rank) || compare(now[k]!, now[one.rank]!) * compare(all[k]!, one) > 0;
    };
    return all.filter((one) => one.fixed && [...moved.keys(), mine].some((k) => !isRight(k, one))).length;
  };
  const back = way > 0 ? -1 : 1;
  const ways = [push(undefined, back, next), push(next, way, after!), push(after, back, next)].filter((moved) => {
    const now = levelsWith(moved);
    return order(now[mine]!, now[next.rank]!) > 0;
  });
  return ways.sort((a, b) => wrong(a) - wrong(b) || a.size - b.size)[0];
}
