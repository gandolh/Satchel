import type { Person } from "@satchel/shared";

export function filterPeople(people: readonly Person[], query: string): Person[] {
  const needle = query.trim().toLocaleLowerCase();
  if (needle === "") return [...people];
  return people.filter((person) => person.displayName.toLocaleLowerCase().includes(needle));
}
