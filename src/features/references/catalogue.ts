import brain from "../../lib/brain";
import { capitalise, referenceText } from "../../lib/entity-references.mjs";
export const referenceCatalogue = () =>
  brain.objects.flatMap((o) => {
    const department = brain.groups.find((g) => g.id === o.group);
    const common = {
      object: o.id,
      objectName: capitalise(o.name),
      department: department?.name ?? "Unassigned",
      color: department?.color ?? "#7a848d",
    };
    return [
      {
        ...common,
        key: o.id,
        label: capitalise(o.name),
        source: o.source,
        property: undefined as string | undefined,
      },
      ...o.properties.map((p) => ({
        ...common,
        key: `${o.id}/${p.id}`,
        label: `${capitalise(o.name)} · ${capitalise(p.name)}`,
        source: p.source,
        property: p.id,
      })),
    ];
  });
export type ReferenceOption = ReturnType<typeof referenceCatalogue>[number];
export const readable = referenceText;
