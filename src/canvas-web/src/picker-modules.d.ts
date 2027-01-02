declare module "virtual:icon-paths" {
  const paths: readonly (readonly [name: string, path: string])[];
  export default paths;
}
declare module "virtual:icon-words" {
  const words: readonly string[];
  export default words;
}
declare module "virtual:emoji" {
  const emoji: readonly (readonly [name: string, words: string, emoji: string])[];
  export default emoji;
}
