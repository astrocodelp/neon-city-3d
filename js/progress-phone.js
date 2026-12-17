import { ACHIEVEMENTS, levelInfo, PERKS, perkRequirement, SKILLS } from './progression.js';

export function progressPhone(root, {progression, unlock, announce}) {
  const level = root.querySelector('#progress-level');
  const bar = root.querySelector('#progress-xp');
  const caption = root.querySelector('#progress-summary');
  const branches = root.querySelector('#progress-skills');
  const milestoneList = root.querySelector('#progress-achievements');
  const skillCards = [];
  const milestones = [];

  for (const [id, skill] of Object.entries(SKILLS)) {
    const section = document.createElement('section');
    section.className = 'progress-card';
    const title = document.createElement('h3');
    const hint = document.createElement('p');
    hint.textContent = skill.source;
    section.append(title, hint);
    const cards = [];
    for (const perk of PERKS.filter(perk => perk.skill === id)) {
      const row = document.createElement('div');
      row.className = 'progress-perk';
      const label = document.createElement('strong');
      label.textContent = perk.title;
      const detail = document.createElement('p');
      detail.textContent = perk.detail;
      const requirement = document.createElement('p');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Unlock ' + perk.title;
      button.onclick = () => {
        announce(unlock(perk.id));
        render();
        if (button.hidden) title.focus();
      };
      title.tabIndex = -1;
      row.append(label, detail, requirement, button);
      section.append(row);
      cards.push({perk, requirement, button});
    }
    branches.append(section);
    skillCards.push({id, title, cards});
  }

  for (const achievement of ACHIEVEMENTS) {
    const entry = document.createElement('li');
    const title = document.createElement('strong');
    const description = document.createElement('p');
    const progress = document.createElement('p');
    title.textContent = achievement.title;
    description.textContent = achievement.description;
    entry.append(title, description, progress);
    milestoneList.append(entry);
    milestones.push({achievement, progress});
  }

  function render() {
    const data = progression.data;
    const summary = levelInfo(data);
    level.textContent = 'Level ' + summary.level;
    bar.max = summary.step;
    bar.value = summary.progress;
    caption.textContent = summary.xp + ' / ' + summary.goal + ' XP · ' + summary.points + (summary.points === 1 ? ' skill point' : ' skill points');
    for (const {id, title, cards} of skillCards) {
      title.textContent = SKILLS[id].name + ' · ' + data.xp[id] + ' XP';
      for (const {perk, requirement, button} of cards) {
        const reason = perkRequirement(data, perk);
        requirement.textContent = reason || 'Costs 1 skill point.';
        button.hidden = Boolean(reason);
      }
    }
    for (const {achievement, progress} of milestones) {
      const day = data.earned[achievement.id];
      progress.textContent = day ? 'Completed on Day ' + day
        : Math.min(achievement.count(data), achievement.target) + ' / ' + achievement.target;
    }
  }

  return {render};
}
