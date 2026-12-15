/** Version web : les petits réglages vont dans le localStorage du navigateur (jamais envoyés ailleurs). */
const available = () => typeof localStorage !== "undefined";

const Storage = {
  getItemSync: (key: string): string | null => (available() ? localStorage.getItem(`aerofolder:${key}`) : null),
  setItemSync(key: string, value: string): void {
    if (available()) localStorage.setItem(`aerofolder:${key}`, value);
  },
  removeItemSync(key: string): void {
    if (available()) localStorage.removeItem(`aerofolder:${key}`);
  },
};

export default Storage;
