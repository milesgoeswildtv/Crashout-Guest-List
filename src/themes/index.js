const shared = {
  underground: {
    name: "Underground",
    moves: ["Heavy hands", "Body shot", "Dirty clinch", "Counter", "Knee to the ribs"],
    opening: (a,b) => `${a.name} vs. ${b.name}. The back-room crowd closes in.`,
    hit: (a,b,m,d) => `${a.name} catches ${b.name} with ${m.toLowerCase()} — ${d} damage.`,
    dodge: (a,b) => `${b.name} ducks under ${a.name}'s swing.`,
    finish: (a,b) => `${a.name} leaves ${b.name} on the concrete.`
  },
  "bad-girls-club": {
    name: "Bad Girls Club",
    moves: ["Hair pull", "Slap combo", "Heel kick", "Bottle service", "Cheap shot"],
    opening: (a,b) => `${a.name} and ${b.name} are throwing down. Cameras are rolling.`,
    hit: (a,b,m,d) => `${a.name} hits ${b.name} with ${m.toLowerCase()} — ${d} damage.`,
    dodge: (a,b) => `${b.name} moves out of the way. Not today.`,
    finish: (a,b) => `${a.name} gets the last word. ${b.name} is DONE.`
  },
  street: {
    name: "Street",
    moves: ["Cross", "Low kick", "Shoulder check", "Counter punch", "Overhand"],
    opening: (a,b) => `${a.name} vs. ${b.name}. The block makes room.`,
    hit: (a,b,m,d) => `${a.name} connects with a ${m.toLowerCase()} — ${d} damage.`,
    dodge: (a,b) => `${b.name} slips the shot.`,
    finish: (a,b) => `${a.name} stands tall. ${b.name} is out.`
  }
};

export function getTheme(key = "underground") {
  return shared[key] ?? shared.underground;
}
export const themeKeys = Object.keys(shared);
