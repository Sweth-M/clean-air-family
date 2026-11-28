/** The advice itself: which recommendations apply at each level, for each household. */
import { MODES, LOW_EMISSION_MODES } from '../constants.js';
import { formatWindow } from './windows.js';

export const HEADLINES = [
  'Air is good today',
  'Air is acceptable today',
  'Air is moderately polluted: take light precautions',
  'Air is poor: change today’s routine',
  'Air is very poor: keep exposure to a minimum',
  'Severe smog: stay indoors',
];

function item(id, text) {
  return { id, text };
}

export function outdoorItems(level, sens, h, windows) {
  const items = [];
  if (level === 0) items.push(item('outdoor-ok', 'Air is good. Normal outdoor play, exercise and school activities are fine.'));
  if (level === 1) {
    items.push(item('outdoor-ok', 'Outdoor activity is fine for most people.'));
    if (h.condition) items.push(item('watch-symptoms', 'Anyone with asthma or a heart condition should watch for symptoms and carry their medicines.'));
  }
  if (level === 2) {
    items.push(item('outdoor-limit', 'Keep long or intense outdoor exercise short and take breaks. Prefer lighter activity.'));
  }
  if (level === 3) {
    items.push(item('outdoor-indoors', 'Move exercise, PE and play indoors. Keep outdoor trips short and necessary.'));
  }
  if (level === 4) {
    items.push(item('outdoor-avoid', 'Avoid outdoor exercise and play. Ask the school to hold sports and assembly indoors.'));
  }
  if (level === 5) {
    items.push(item('outdoor-stay-in', 'Stay indoors. Go out only for essential trips, wearing a fitted N95/FFP2 respirator.'));
  }
  if (level >= 2 && sens && !h.youngChildren) {
    items.push(item('sensitive-extra', 'Sensitive family members should take the more cautious option today.'));
  }
  if (level >= 2 && h.youngChildren) {
    items.push(item('children-extra', 'Children breathe faster for their size, so keep their outdoor time shortest of all.'));
  }
  if (level >= 2 && h.seniors) {
    items.push(item('seniors-extra', 'Older adults should skip early-morning walks, when smog is usually densest, and walk indoors instead.'));
  }
  if (level >= 2 && h.pregnant) {
    items.push(item('pregnancy-extra', 'During pregnancy, avoid busy roads and long outdoor spells today.'));
  }
  if (level >= 2 && h.condition) {
    items.push(
      item(
        'condition-plan',
        'Keep reliever medicines within reach and follow your doctor’s action plan. Seek medical care for wheezing, chest tightness or breathlessness.',
      ),
    );
  }
  if (level >= 1 && windows) {
    items.push(
      item(
        'best-time',
        `If you must go out, the cleanest window today is ${formatWindow(windows.best)} (about ${windows.best.avgPm25} µg/m³ PM2.5) versus ${formatWindow(windows.worst)} at about ${windows.worst.avgPm25} µg/m³.`,
      ),
    );
  }
  return items;
}

export function protectionItems(level, h) {
  if (level < 3) return [];
  const items = [item('mask', 'Wear a well-fitted N95/FFP2 respirator for commutes and outdoor errands. Cloth and surgical masks do not filter fine smog particles well.')];
  if (h.youngChildren) {
    items.push(
      item(
        'mask-kids',
        'Masks are not recommended for babies under 2. For older children, use a child-sized respirator only under supervision, and keep young children indoors as the better option.',
      ),
    );
  }
  return items;
}

export function indoorItems(level, home, sens, windows) {
  const items = [];
  if (level <= 1) {
    items.push(item('ventilate-free', 'Open windows to air the home. Cook with the exhaust fan on.'));
  } else if (windows) {
    items.push(
      item(
        'ventilate-window',
        `Keep windows shut around ${formatWindow(windows.worst)}, when smog is heaviest. Air the rooms briefly around ${formatWindow(windows.best)}.`,
      ),
    );
  } else {
    items.push(item('ventilate-generic', 'Keep windows shut in the early morning and evening when smog is heaviest. Air the rooms briefly around midday.'));
  }

  if (level >= 2) {
    items.push(
      home.purifier
        ? item('purifier-run', 'Run your air purifier on auto in the room where the family spends most time, with the door closed. Keep filters on schedule.')
        : item('diy-purifier', 'Build a low-cost Corsi–Rosenthal box: a box fan with four MERV-13 furnace filters taped around it. It cleans a room noticeably.'),
    );
    items.push(item('clean-surfaces', 'Damp-mop and wipe surfaces instead of dry sweeping. Skip incense, mosquito coils and indoor smoking, which add more particles.'));
    items.push(item('plants-myth', 'Indoor plants do not clean air meaningfully. Do not rely on them in place of ventilation control or filtration.'));
  }
  if (level >= 3 && sens) {
    items.push(item('clean-room', `Make one bedroom a clean-air room: seal gaps with weather strips, keep the door closed and run ${home.purifier ? 'the purifier' : 'a filter box'} there overnight.`));
  }

  if (home.cooking === 'biomass' && level >= 1) {
    items.push(item('cooking-biomass', 'Cook with a chimney or in a well-ventilated area. Smoke from wood, charcoal or dung cakes adds a lot of PM2.5 indoors.'));
  } else if (home.cooking === 'lpg' && level >= 2) {
    items.push(item('cooking-lpg', 'Run the chimney or exhaust fan while cooking and for 15 minutes after. Keep the kitchen door closed.'));
  } else if (home.cooking === 'induction' && level >= 2) {
    items.push(item('cooking-induction', 'Induction cooking adds little indoor smoke. Still use the exhaust fan when frying.'));
  }
  return items;
}

/** One sentence describing the suggested commute swap and what it saves. */
function swapSentence(commute, impact) {
  const { swap, weeklyCo2SavedKg } = impact;
  const parts = [
    `Switch your ${commute.distanceKm} km commute from ${MODES[swap.from].phrase} to ${MODES[swap.to].phrase} (about ${swap.minutesOneWay} min each way)`,
  ];
  if (weeklyCo2SavedKg > 0) parts.push(`to save about ${weeklyCo2SavedKg} kg of CO₂ a week`);
  const ending = swap.exposureCutPct > 0
    ? ` and cut your commute exposure by about ${swap.exposureCutPct}%.`
    : '. This is mainly about emissions, since travelling in the open air can expose you to somewhat more pollution than a closed car.';
  return parts.join(' ') + ending;
}

export function routineItems(input, impact) {
  const { commute, household: h } = input;
  const items = [];
  const driving = commute.mode === 'twowheeler' || commute.mode.startsWith('car_');

  if (impact.swap) {
    items.push(item('commute-swap', swapSentence(commute, impact)));
  } else if (LOW_EMISSION_MODES.includes(commute.mode)) {
    items.push(item('commute-good', 'Your usual way of travelling is already low-emission. Keep it up.'));
  }

  if (driving) {
    items.push(item('no-idling', 'Switch the engine off at long red lights and at school gates. Idling adds avoidable exhaust where children gather.'));
    items.push(item('puc', 'Keep the vehicle serviced and its pollution-under-control (PUC) certificate valid.'));
    items.push(item('trip-chain', 'Combine errands into one trip instead of several short drives.'));
  }
  if (h.youngChildren && commute.mode.startsWith('car_')) {
    items.push(item('school-carpool', 'Share the school run with neighbours to cut vehicles at the school gate.'));
  }
  items.push(item('no-burning', 'Never burn leaves, garbage or coal/wood for warmth. Use layers, blankets or electric heating instead.'));
  return items;
}
