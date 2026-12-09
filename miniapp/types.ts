import type {Appearance} from "./armory";
export type Move = { category:"HIGH"|"MID"|"LOW";name:string;description:string };
export type Clip = {kind:"plate";src:string;frames:number;fps:number} | { kind:"gif"|"webp";src:string;durationMs?:number } | {
  kind:"sheet";src:string;frames:number;columns:number;width:number;height:number;fps:number
};
type Artwork = { portrait:string|null;fullBody:string|null;animation:Partial<Record<"idle"|"HIGH"|"MID"|"LOW",Clip>>|null;mirrorSafe:boolean };
export type Fighter = Artwork & { family?:{fighter_id:string;weapon_id:string;display_name:string};armory?:Appearance;id:string;name:string;weapon:string|null;biography:string|null;selectable:boolean;
  skins:Record<string,Artwork & {label:string}>;skinId?:string;skinLabel?:string;moves:Move[] };
export type Config = { development:boolean;telegram:boolean;discord:boolean;network:string;networkSignIn:boolean;botUsername:string|null;wagers:false;feed:false };
export type RecordStats = { played:number;wins:number;losses:number;draws:number;knockouts:number;crowns:number };
export type Profile = { id:string;name:string;avatar:string|null;fighter:string|null;skins:Record<string,string>;credits:number;stats:RecordStats;
  recent:{id:string;mode:string;reason:string|null}[];favorites:string[];linked:string[];cosmetics:{name:string;equipped:number}[];
  ledger:{delta:number;reason:string;created_at:number}[];discoverable:boolean;blocks:{id:string;name:string}[];starter:boolean;admin:boolean };
export type Mode = "manual"|"automated";
export type Round = { round:number;pick_a:Move["category"];pick_b:Move["category"];hp_a:number;hp_b:number;damage_a:number;damage_b:number;narration:string };
export type Side = { armory?:Appearance; id:string;name:string;character:string;skin:string;hp:number };
export type Fight = { id:string;state:string;mode:Mode;viewer:"a"|"b"|null;a:Side;b:Side;round:number;deadline:number;
  startingHealth:number;ownPick:Move["category"]|null;winner:string|null;reason:string|null;practice:boolean;rounds:Round[];commitment:string|null };
export type Invite = { id:string;code?:string;name?:string;fighter:string;mode:Mode;expires:number;state:string };
export type Active = { fights:{id:string;state:string;mode:Mode;deadline:number;a:string;opponent:string;reason:string|null}[];invites:Invite[];
  queue:{mode:Mode;expires:number}|null };
export type Event = { id:string;name:string;sponsor:string;description:string;status:string;owner:boolean;manage:boolean;code:string|null;
  capacity:number;ends:number;hybrid:boolean;mode:Mode;entered:boolean;entries:{id:string;name:string}[];
  placements:{place:number;name:string}[];prizes:{place:number;label:string;approved_at:number|null}[];
  bracket:{id:string;round:number;position:number;a:string|null;b:string|null;winner:string|null;status:string;fight:string|null;
    mode:Mode;reason:string|null;fightState:string|null}[] };
export type Draft = { kind:"queue"|"target"|"open"|"bot";mode:Mode;fighter:string;opponent:string;bot:string;public:boolean };
export type Screen = "lobby"|"roster"|"fighter"|"create"|"join"|"active"|"spectate"|"arena"|"events"|"event"|"event-create"|"profile"|"rankings"|"settings"|"help"|"inbox";
export type Route = {screen:Screen;id?:string;code?:string};
export type Telegram = {initData?:string;ready?:()=>void;expand?:()=>void;platform?:string;colorScheme?:string;
  BackButton?:{show:()=>void;hide:()=>void;onClick:(fn:()=>void)=>void;offClick:(fn:()=>void)=>void};
  HapticFeedback?:{impactOccurred:(style:string)=>void};enableClosingConfirmation?:()=>void;disableClosingConfirmation?:()=>void;
  openLink?:(url:string)=>void;openTelegramLink?:(url:string)=>void;
  onEvent?:(name:string,fn:()=>void)=>void;offEvent?:(name:string,fn:()=>void)=>void;
  contentSafeAreaInset?:{top:number;bottom:number;left:number;right:number};
  themeParams?:{accent_text_color?:string};viewportStableHeight?:number };
export const label = (category:string) => category==="MID"?"MED":category;
export const modeLabel = (mode:string) => mode==="automated"?"Automatic":"Manual";
export const telegram = () => (window as Window & {Telegram?:{WebApp?:Telegram}}).Telegram?.WebApp;

export function withSkin(fighter:Fighter,requested?:string):Fighter;
export function withSkin(fighter:Fighter|undefined,requested?:string):Fighter|undefined;
export function withSkin(fighter:Fighter|undefined,requested="default") {
  if (!fighter) return undefined;
  const skins=fighter.skins ?? {};
  const id=Object.hasOwn(skins,requested) ? requested : "default";
  const skin=skins[id];
  if (!skin || Object.keys(skins).length<=1) return fighter;
  return {...fighter,...(id==="default" ? {} : skin),skinId:id,skinLabel:skin.label};
}
