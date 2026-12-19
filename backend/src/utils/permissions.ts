export interface PermissionOverrideEntry {
  code: string;
  effect: 'ALLOW' | 'DENY';
}

export function resolveEffectivePermissions(
  rolePermissionCodes: string[],
  overrides: PermissionOverrideEntry[]
): string[] {
  const effective = new Set<string>(rolePermissionCodes);
  for (const override of overrides) {
    if (override.effect === 'ALLOW') {
      effective.add(override.code);
    } else if (override.effect === 'DENY') {
      effective.delete(override.code);
    }
  }
  return Array.from(effective).sort();
}

export function hasPermission(userPermissions: ReadonlySet<string>, required: string): boolean {
  return userPermissions.has(required);
}
