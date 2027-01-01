// @vertique/ui-forms: schema-driven forms. A JSON Schema, optional hints and an optional prefill become an
// accessible, validated form that returns the exact value. Importing this module registers nothing; call
// `registerForm()` to define `<vertique-form>`.

export { humanize } from './form-hints.js'
export type { FieldHint, HintMap } from './form-hints.js'
export type { FieldMode, FieldModes } from './form-modes.js'
export { createEnv, fieldLabel, enumLabel, pickWidget, buildFieldState, arrangeProperties, compileCached } from './form-model.js'
export type { FormEnv, FormSource } from './form-model.js'
export { formStyles } from './form-styles.js'
export { createFieldRegistry } from './form-types.js'
export type {
  WidgetFieldType,
  FieldState,
  FieldWidgetHandle,
  FieldWidget,
  FieldRegistry,
  FormProblemView,
  FormRendererContext,
  FormRendererHandle,
  FormRenderer,
  LabelResolver
} from './form-types.js'
export { WidgetHost } from './form-widget-host.js'
export { createMoneyWidget } from './form-widgets.js'
export { createFormElement, registerForm } from './form.js'
export type {
  FormDefinition,
  FormBinding,
  FormValidation,
  FormState,
  FormInput,
  FormElement,
  FormElementEventMap,
  FormDirtyDetail,
  FormStateDetail,
  FormDiscardedDetail
} from './form.js'
export { compileSchema } from './schema-compile.js'
export type { UnsupportedReason, SchemaProblem, ObjectNode, SchemaNode, CompiledSchema } from './schema-compile.js'
export { isDate, isDateTime, validateValue } from './schema-validate.js'
export type { ValueProblem } from './schema-validate.js'
export { LIMITS, isPlainObject, hasOwn, cloneModel, contentKey, appendPointer } from './schema-values.js'
export type { JsonObject } from './schema-values.js'
export type {
  FilterBinding, FilterControl, FilterController, FilterOptions, FilterValidator, SummaryEntry
} from './filter-types.js'
export { createFilterController } from './filter-controller.js'
