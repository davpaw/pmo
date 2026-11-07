/** Browser-safe explicit registration boundary; never imports Node discovery,
 * tenant settings or record converters. Source bindings come from the host producer.
 */
export { PMO_DECLARATION_FORMAT, PMO_DECLARATION_KEYS, PMO_PRIVACY_CLASSES, governPmoEntityDeclarations as reviewEntityDeclarations } from '../../../src/contracts/pmo-entities.js'