const themes = {
  underground: {
    name: "Underground",
    opening: (a,b) => `${a.name} vs. ${b.name}. The back-room crowd closes in.`,
    exchange: ["{winner} gets the room on their side. {loser} gets a receipt."]
  },
  "bad-girls-club": {
    name: "Bad Girls Club",
    opening: (a,b) => `${a.name} and ${b.name} are throwing down. Cameras are rolling.`,
    exchange: [
      "{winner} takes the exchange. {loser} is already filming a rebuttal.",
      "{winner} gets the better angle. {loser} wants the other camera."
    ]
  },
  street: {
    name: "Street",
    opening: (a,b) => `${a.name} vs. ${b.name}. The block makes room.`,
    exchange: [
      "{winner} wins the exchange. {loser} sends something back across the curb.",
      "{winner} finds room to work. {loser} makes the crowd take another step back."
    ]
  }
};

export function getTheme(key = "underground") {
  return Object.hasOwn(themes,key) ? themes[key] : themes.underground;
}
export const themeKeys = Object.keys(themes);
