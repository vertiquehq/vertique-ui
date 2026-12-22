// Message descriptors. A descriptor names a message, carries its English source and tells translators where it appears.
// The build extracts the English catalogue from `defineMessages` calls and ships built-in messages precompiled.

/**
 * A message parsed ahead of time, as `formatjs compile --ast` writes it. Treat it as opaque data:
 * a host never builds one by hand.
 */
export type PrecompiledMessage = readonly Readonly<Record<string, unknown>>[]

/** One message of a catalogue: ICU MessageFormat text, or the same message precompiled. */
export type LocaleMessage = string | PrecompiledMessage

/** Names a message and carries its English source. */
export interface MessageDescriptor {
  /** Stable catalogue key. The first dotted segment is the namespace that is loaded on demand. */
  readonly id: string
  /** English ICU MessageFormat source. A build step may replace the text by its precompiled form. */
  readonly defaultMessage: LocaleMessage
  /** Context for translators: where the text appears and what each placeholder stands for. */
  readonly description?: string
}

/** A value a message can show. Numbers must be finite; dates are formatted in the context's zone. */
export type MessageValue = string | number | bigint | boolean | Date

/** Values by placeholder name. */
export type MessageValues = Readonly<Record<string, MessageValue | null | undefined>>

/**
 * Renders the content of a tag such as `<b>text</b>`. It receives the already formatted content
 * and returns what replaces the tag: a string or a host-defined value such as a template.
 */
export type TagFunction<T = never> = (chunks: ReadonlyArray<string | T>) => string | T | ReadonlyArray<string | T>

/** Tag functions by tag name. */
export type MessageTags<T = never> = Readonly<Record<string, TagFunction<T>>>

/** Formats a descriptor to text. A bound `LocaleContext.formatMessage` has this shape. */
export type FormatMessage = (descriptor: MessageDescriptor, values?: MessageValues) => string

/** Declares a group of messages. The build extracts them and compiles their English text; it returns the group unchanged. */
export function defineMessages<T extends Readonly<Record<string, MessageDescriptor>>>(messages: T): T {
  return messages
}

/** Declares one message. See {@link defineMessages}. */
export function defineMessage<T extends MessageDescriptor>(message: T): T {
  return message
}
