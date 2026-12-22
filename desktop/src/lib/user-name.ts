/** `Settings.user_name` of a new workspace (`DEFAULT_USER_NAME`, app/src/domain/model.rs): not a name the person chose. */
export const UNNAMED = 'You';

/** The name the person chose, or nothing. */
export const chosenName = (name: string): string => (name === UNNAMED ? '' : name);
