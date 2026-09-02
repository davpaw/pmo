# Student Portal API Documentation

This document describes the public API and module interfaces for the Student Portal project.

## Module Structure

The portal is organized into several logical modules:

```
src/
├── constants.js      # Configuration constants and registries
├── utils.js          # Utility functions
├── branding.js       # Branding and theming logic  
├── state.js          # State management and persistence
├── lifecycle-status.js # Student lifecycle management
├── application-status.js # Application status handling
├── main.js           # Main application (legacy, being refactored)
└── main.modular.js   # New modular entry point (work in progress)
```

## Constants Module (`constants.js`)

### Exported Constants

#### Storage Keys
- `STORAGE_KEY` - Branding persistence key
- `WIDGET_STORAGE_KEY` - Widget preferences key
- `THEME_STORAGE_KEY` - Theme preferences key
- `ICON_ORDER_STORAGE_KEY` - Icon ordering key
- `TOP_ROW_ORDER_STORAGE_KEY` - Top row card ordering key
- And others for various feature stores...

#### Academic Configuration
- `PHASE_LABELS` - Human-readable labels for academic phases
- `PHASE_ORDER` - Ordered array of academic phases
- `WEEKDAY_ORDER` - Ordered array of weekdays
- `REGISTRATION_MODALITY_OPTIONS` - Available registration modalities
- `CLASS_LOCATION_ROTATION` - Demo location strings

#### Branding Presets
- `BRANDING_SOURCE_PRESETS` - Pre-configured branding themes by domain

#### Theme Registry
- `THEME_REGISTRY` - Available UI themes with CSS variables

#### Widget System
- `WIDGET_REGISTRY` - All available widgets with metadata
- `DEFAULT_WIDGETS` - Default widgets for new users
- `STUDENT_MODULE_WIDGET_IDS` - Set of student-specific widget IDs

### Usage
```javascript
import { WIDGET_REGISTRY, THEME_REGISTRY, PHASE_LABELS } from './constants.js'

// Get all widgets
const allWidgets = WIDGET_REGISTRY

// Get widget by ID
const classesWidget = WIDGET_REGISTRY.find(w => w.id === 'classes')

// Access phase labels
const currentPhaseLabel = PHASE_LABELS.finals // "End of semester / finals"
```

## Utilities Module (`utils.js`)

### Exported Functions

#### String Utilities
- `toDisplayLabelFromId(value)` - Convert kebab-case ID to Title Case
- `getWidgetRegistryProfile(widgetId)` - Get detailed profile for widget

#### Security
- `escapeHtml(value)` - Escape HTML to prevent XSS

#### Formatting
- `formatCurrency(value)` - Format number as USD currency
- `toMonthDayNumber(date)` - Convert date to MMDD number
- `getPhaseLabel(phase)` - Get human-readable phase label

#### Hashing & Identification
- `hashCode(value)` - Generate consistent hash from string
- `normalizeDomain(value)` - Normalize domain name
- `buildBrandingFromDomain(domain)` - Build branding config from domain

#### Domain Parsing
- `inferBrandingDomainFromPrompt(question)` - Extract domain from user prompt
- `extractBrandingDomainFromPrompt(question)` - Extract domain with fallback logic
- `getRandomLocation()` - Get random location from rotation

### Usage
```javascript
import { escapeHtml, formatCurrency, toDisplayLabelFromId } from './utils.js'

// Escape user content
const safeHtml = escapeHtml(userInput)

// Format money
const price = formatCurrency(1234.56) // "$1,234.56"

// Convert widget ID to display name
const displayName = toDisplayLabelFromId('student-id') // "Student Id"
```

## Branding Module (`branding.js`)

### Exported Functions

#### Default Branding
- `buildDefaultBrand(student, portalBranding)` - Create default brand for student
- `buildBrandThemeFromSource(domain, student)` - Create theme from domain

#### Storage Management
- `parseStore()` - Parse branding store from localStorage
- `saveStore(brandProfiles)` - Save branding store to localStorage
- `parseBrandSourceStore()` - Parse brand source store
- `saveBrandSourceStore(brandSourceProfiles)` - Save brand source store
- `readTheme(portalBranding)` - Read current theme from localStorage
- `writeTheme(themeId)` - Write theme to localStorage
- `getTheme(themeId)` - Get theme configuration by ID

#### Brand Management
- `setBrandSourceDomain(domainValue, student, state)` - Set brand source domain
- `applyBrandingSourceFromAI(question, state, getStudent)` - Apply branding from AI prompt
- `buildBrandingCarouselOptions(domain)` - Build carousel options for domain
- `setBrand(partial, student, state)` - Set brand configuration
- `getBrand(student, state, portalBranding)` - Get current brand configuration
- `getWidgetAccentColor(widgetId, theme, portalBranding)` - Get accent color for widget

### Usage
```javascript
import { getBrand, setBrand, getTheme, buildBrandingCarouselOptions } from './branding.js'

// Get current theme
const theme = getTheme()

// Get current brand
const brand = getBrand(currentStudent, state, portalBranding)

// Set custom branding
setBrand({ accent: '#ff0000', motto: 'Custom Portal' }, currentStudent, state)

// Build branding carousel
const options = buildBrandingCarouselOptions('steelers.com')
```

## State Module (`state.js`)

### Exported Functions

#### Storage Management
- `parseWidgetStore()` - Parse widget store from localStorage
- `saveWidgetStore(widgetProfiles)` - Save widget store
- `parseIconOrderStore()` - Parse icon order store
- `saveIconOrderStore(iconOrderProfiles)` - Save icon order store
- `parseTopRowOrderStore()` - Parse top row order store
- `saveTopRowOrderStore(topRowOrderProfiles)` - Save top row order store
- And similar functions for class messages, attachments, support tickets, etc.

#### State Initialization
- `initState(portalBranding, defaultStudent)` - Initialize application state

#### Widget Management
- `getSelectedWidgets(state, student, getWidgetRegistryById)` - Get selected widgets
- `setSelectedWidgets(state, student, widgetIds, getWidgetRegistryById)` - Set selected widgets
- `toggleWidgetSelection(state, student, widgetId, getWidgetRegistryById)` - Toggle widget
- `getOrderedSelectedWidgets(state, student)` - Get ordered widgets
- `moveSelectedWidgetToEnd(state, widgetId, student)` - Reorder widget

### Usage
```javascript
import { initState, getSelectedWidgets, toggleWidgetSelection } from './state.js'

// Initialize state
const state = initState(portalBranding, defaultStudent)

// Get selected widgets
const selectedWidgets = getSelectedWidgets(state, currentStudent)

// Toggle widget selection
toggleWidgetSelection(state, currentStudent, 'schedule')
```

## Lifecycle Status Module (`lifecycle-status.js`)

### Exported Functions

- `buildPortalLifecycleStatus(student)` - Build complete lifecycle status for student

### Input
- `student` - Student object with status, roles, and studentType

### Output
Returns object with:
- `workflowType` - Student workflow type
- `lifecycle` - Complete lifecycle state
- `stageMeta` - Current stage metadata
- `actionCards` - Array of action cards for current state

### Usage
```javascript
import { buildPortalLifecycleStatus } from './lifecycle-status.js'

const status = buildPortalLifecycleStatus(currentStudent)
// status.workflowType
// status.lifecycle.lifecycleStage
// status.actionCards[0].label
```

## Application Status Module (`application-status.js`)

### Exported Functions

- `buildStudentApplicationStatus(options)` - Build application status object
- `studentPortalApplicationStatus` - Pre-configured application status instance

### Usage
```javascript
import { buildStudentApplicationStatus, studentPortalApplicationStatus } from './application-status.js'

// Build custom status
const status = buildStudentApplicationStatus({
  lifecycleStage: 'applicant',
  nextAction: 'Review checklist',
  missingItems: ['Transcript', 'Recommendation'],
  holdCount: 1
})

// Use pre-configured status
const defaultStatus = studentPortalApplicationStatus
```

## Integration Points

### Workspace Dependencies

The portal integrates with several workspace packages:

#### Data Models
- `@highered/shared-personalization` - Shared personalization defaults
- `@highered/student-shell` - Student shell component
- `@highered/student-academics` - Academics module
- `@highered/student-aid` - Financial aid integration
- `@highered/student-registration` - Registration module
- `@highered/student-records` - Records module
- `@highered/student-support` - Support module

#### Contracts
- `@highered/src/contracts/student-aid-integration.js` - Aid integration contracts
- `@highered/src/contracts/student-lifecycle.js` - Student lifecycle contracts

#### Integrations
- `@highered/src/integrations/logmap-client.js` - LogMap integration
- `@highered/src/integrations/ai-router-client.js` - AI router integration
- `@highered/src/integrations/jira-client.js` - Jira integration

### Data Sources
- `@highered/src/portal-data.js` - Core portal data (students, roles, models)

## Migration Guide

### From Monolithic to Modular

The portal is currently being migrated from a monolithic `main.js` to a modular architecture. 

#### Current State
- All functionality works in `main.js`
- New modules are available but not fully integrated
- Vite configuration supports both old and new approaches

#### Migration Steps

1. **Import Replacement**
   Replace absolute imports:
   ```javascript
   // Old
   import { financeModel } from '../../../src/portal-data.js'
   
   // New
   import { financeModel } from '@highered/src/portal-data.js'
   ```

2. **State Management**
   Move state-related code to use `state.js` functions

3. **Branding Logic**
   Move branding code to use `branding.js` functions

4. **Utility Functions**
   Move common utilities to `utils.js`

5. **Constants**
   Move constants to `constants.js`

### Vite Configuration

The portal now uses explicit Vite configuration with:
- Path aliases for cleaner imports
- Code splitting for better performance
- TypeScript support
- Proper build output configuration

See `vite.config.js` for details.

## TypeScript Support

TypeScript is supported with `tsconfig.json` configured for:
- ES2020 target
- Bundler module resolution
- Strict type checking
- Path aliases matching Vite configuration

### Usage with TypeScript

```typescript
// Import types and modules
import type { Student } from '@highered/src/types'
import { getBrand } from './branding.js'

interface AppState {
  studentId: string
  themeId: string
  // ... other state properties
}
```

## Testing

Tests use Node.js built-in test runner:

```bash
# Run all tests
npm test

# Run with watch mode
npm run test:watch

# Run with coverage
npm run test:coverage
```

See `lifecycle-status.test.js` for examples.

## Future Roadmap

1. **Complete Modular Refactoring**
   - Finish migrating remaining functionality from `main.js` to modules
   - Remove circular dependencies
   - Optimize module boundaries

2. **TypeScript Migration**
   - Add type definitions for all modules
   - Gradually migrate JavaScript files to TypeScript
   - Enable strict type checking

3. **Performance Optimization**
   - Implement lazy loading for widgets
   - Add code splitting for large modules
   - Optimize build output

4. **Enhanced Testing**
   - Add more unit tests
   - Create integration tests
   - Add end-to-end tests

5. **Documentation**
   - Complete API documentation
   - Add usage examples
   - Create migration guides

---

**Last Updated:** 2026-09-01  
**Version:** 0.1.0  
**Status:** Modular refactoring in progress