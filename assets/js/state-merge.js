// Compare the last shared state with the changes made in each tab.
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const equal = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

function recordsByKey(records, keyOf) {
  const counts = new Map();
  return new Map(records.map(record => {
    const key = keyOf(record);
    const count = (counts.get(key) || 0) + 1;
    counts.set(key, count);
    return [`${key}:${count}`, record];
  }));
}

function mergeList(base, local, remote, keyOf, path, emptyDay) {
  const previous = recordsByKey(base || [], keyOf);
  const own = recordsByKey(local, keyOf);
  const other = recordsByKey(remote, keyOf);
  const keys = new Set([...other.keys(), ...own.keys()]);
  return [...keys].flatMap(key => {
    const item = mergeValue(previous.get(key), own.get(key), other.get(key), path, emptyDay);
    return item === undefined ? [] : [item];
  });
}

function mergeValue(base, local, remote, path, emptyDay) {
  if (equal(local, base)) return remote;
  if (equal(remote, base) || equal(local, remote)) return local;

  const isDay = path.length === 2 && path[0] === 'logsByDate';
  if (isDay && local && remote && !base) base = emptyDay;

  if (Array.isArray(local) && Array.isArray(remote)) {
    if (path[0] === 'logsByDate' && path[2] === 'meals') {
      return mergeList(base, local, remote, item => item.id || JSON.stringify(item), path, emptyDay);
    }
    if (path[0] === 'weightHistory') return mergeList(base, local, remote, item => item.date, path, emptyDay);
    if (['habitsCatalog', 'foodFavorites'].includes(path[0]) || path.join('.') === 'shopping.customItems') {
      return mergeList(base, local, remote, item => item.id, path, emptyDay);
    }
    if (path[0] === 'weeklyPlan' && ['days', 'readyDays'].includes(path[1]) && local.length === remote.length) {
      return local.map((item, index) => mergeValue(base?.[index], item, remote[index], [...path, index], emptyDay));
    }
  }

  if (isObject(local) && isObject(remote)) {
    const keys = new Set([...Object.keys(remote), ...Object.keys(local)]);
    return Object.fromEntries([...keys].flatMap(key => {
      const value = mergeValue(base?.[key], local[key], remote[key], [...path, key], emptyDay);
      return value === undefined ? [] : [[key, value]];
    }));
  }
  return local;
}

export function mergeSavedState(base, local, remote, emptyDay) {
  const merged = mergeValue(base, local, remote, [], emptyDay);
  // The date someone is looking at belongs to their tab.
  return { ...merged, selectedDate: local.selectedDate };
}
