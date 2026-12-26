interface Stage { name: string; what: string; state: string }

/** The stages of the roadmap with what the home page says about each, by its English name: a text and the page of the manual it leads to. */
export const stagesOf = (stages: Stage[], texts: Record<string, [what: string, page: string]>, words = (text: string) => text) => {
  const names = stages.map(({ name }) => name);
  const wrong = [...names.filter((name) => !texts[name]), ...Object.keys(texts).filter((name) => !names.includes(name))];
  if (wrong.length > 0) throw new Error(`apps/site/lib/home: the stages of docs/ROADMAP.md and those of the home page differ: ${wrong.join(', ')}`);
  return stages.map(({ name, state }) => ({ name: words(name), state: words(state), what: texts[name][0], page: texts[name][1] }));
};
