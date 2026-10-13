const specification = {
  openapi: '3.1.0',
  info: {
    title: 'in-cash-out Local API',
    version: '0.1.0',
  },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      Problem: {
        type: 'object',
        required: ['type', 'title', 'status'],
        properties: {
          type: { type: 'string', format: 'uri' },
          title: { type: 'string' },
          status: { type: 'integer' },
          detail: { type: 'string' },
        },
      },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    '/accounts': {
      get: { summary: 'List active household accounts', parameters: [{ name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } }, { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0, maximum: 10000 } }], responses: { '200': { description: 'Account page' }, '401': { description: 'Authentication required' }, '404': { description: 'Household not found' } } },
      post: { summary: 'Create an unconfirmed account (administrator only)', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'name', 'type'], properties: { balanceClass: { type: 'string', enum: ['asset', 'credit_card_liability'] } } } } } }, responses: { '201': { description: 'Unconfirmed account created' }, '400': { description: 'Invalid request' }, '401': { description: 'Authentication required' }, '403': { description: 'Administrator role required' } } },
    },
    '/accounts/{id}': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }],
      patch: { summary: 'Update an account (administrator only)', responses: { '200': { description: 'Account updated' }, '400': { description: 'Invalid request' }, '403': { description: 'Administrator role required' }, '404': { description: 'Resource not found' } } },
      delete: { summary: 'Soft-delete an account (administrator only)', responses: { '204': { description: 'Account soft-deleted' }, '403': { description: 'Administrator role required' }, '404': { description: 'Resource not found' } } },
    },
    '/accounts/{id}/opening': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }],
      post: { summary: 'Confirm one immutable dated account opening (administrator only)', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['asOfDate', 'balanceCents'], properties: { asOfDate: { type: 'string', format: 'date' }, balanceCents: { type: 'integer' } } } } } }, responses: { '201': { description: 'Opening confirmed' }, '400': { description: 'Invalid amount or date' }, '403': { description: 'Administrator role required' }, '404': { description: 'Account not found' }, '409': { description: 'Opening already confirmed or account not classified' } } },
    },
    '/accounts/{id}/manual-movements': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
      get: { summary: 'List manual account movements', parameters: [{ name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } }, { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0, maximum: 10000 } }], responses: { '200': { description: 'Audited manual account movement page' }, '404': { description: 'Household not found' } } },
      post: { summary: 'Create a dated manual account movement', parameters: [{ name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'kind', 'amountCents', 'effectiveDate', 'description'], properties: { householdId: { type: 'string', format: 'uuid' }, kind: { type: 'string', enum: ['increase', 'decrease'] }, amountCents: { type: 'integer', minimum: 1 }, effectiveDate: { type: 'string', format: 'date' }, description: { type: 'string', maxLength: 160 } } } } } }, responses: { '201': { description: 'Audited movement and matching account posting created once' }, '400': { description: 'Invalid movement, date, or account' }, '409': { description: 'Competence closed; reopen it before changing the account' } } },
    },
    '/accounts/{id}/manual-movements/{movementId}/reverse': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'movementId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
      post: { summary: 'Reverse a manual account movement without deleting history', parameters: [{ name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'reason'], properties: { householdId: { type: 'string', format: 'uuid' }, reason: { type: 'string', minLength: 1, maxLength: 240 } } } } } }, responses: { '200': { description: 'Original preserved and one reversal posting created' }, '404': { description: 'Movement not found' }, '409': { description: 'Movement already reversed or competence closed' } } },
    },
    '/account-transfers': {
      get: { summary: 'List paired household transfers and card bill payments', parameters: [{ name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } }, { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0 } }], responses: { '200': { description: 'Transfer history page' }, '404': { description: 'Household not found' } } },
      post: { summary: 'Create a planned, pending, or paid paired transfer', parameters: [{ name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'kind', 'status', 'description', 'amountCents', 'competence', 'effectiveDate'], properties: { kind: { type: 'string', enum: ['asset_transfer', 'card_payment'] }, sourceAccountId: { type: 'string', format: 'uuid' }, destinationAccountId: { type: 'string', format: 'uuid' } } } } } }, responses: { '201': { description: 'Transfer created with atomic paired postings when paid' }, '400': { description: 'Invalid transfer or account pairing' }, '409': { description: 'Idempotency key conflict' } } },
    },
    '/account-transfers/{id}': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }],
      delete: { summary: 'Permanently remove a transfer and its account postings and audit history', parameters: [{ name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Transfer deleted and both account balances recalculated' }, '404': { description: 'Transfer not found' }, '409': { description: 'Transfer is system-generated or affects a closed competence' } } },
    },
    '/account-transfers/{id}/settle': {
      post: { summary: 'Settle a planned or pending transfer with paired accounts', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Transfer settled and both account effects posted' }, '400': { description: 'Invalid transfer or account pairing' }, '409': { description: 'Transfer already settled or cancelled' } } },
    },
    '/account-transfers/{id}/reverse': {
      post: { summary: 'Reverse a paid transfer with exact compensating postings', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string' } }], responses: { '200': { description: 'Transfer reversed' }, '400': { description: 'Reversal reason required' }, '409': { description: 'Transfer is not paid' } } },
    },
    '/categories': {
      get: { summary: 'List active household categories', parameters: [{ name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } }, { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0, maximum: 10000 } }], responses: { '200': { description: 'Category page' }, '401': { description: 'Authentication required' }, '404': { description: 'Household not found' } } },
      post: { summary: 'Create a category (administrator only)', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'name', 'type'] } } } }, responses: { '201': { description: 'Category created' }, '400': { description: 'Invalid request or parent household mismatch' }, '403': { description: 'Administrator role required' } } },
    },
    '/categories/{id}': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }],
      patch: { summary: 'Update a category (administrator only)', responses: { '200': { description: 'Category updated' }, '400': { description: 'Invalid request or parent household mismatch' }, '403': { description: 'Administrator role required' }, '404': { description: 'Resource not found' } } },
      delete: { summary: 'Soft-delete a category (administrator only)', responses: { '204': { description: 'Category soft-deleted' }, '403': { description: 'Administrator role required' }, '404': { description: 'Resource not found' } } },
    },
    '/income-sources': {
      get: { summary: 'List household income configuration', parameters: [{ name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } }, { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0, maximum: 10000 } }], responses: { '200': { description: 'Income source page' }, '401': { description: 'Authentication required' }, '404': { description: 'Household not found' } } },
      post: { summary: 'Create a participant PF source or company PJ source', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'name', 'sourceKind', 'category', 'monthlyNetAmountCents'], properties: { monthlyGrossAmountCents: { type: ['integer', 'null'], minimum: 0, description: 'Optional gross monthly income in cents.' }, monthlyDeductionsAmountCents: { type: ['integer', 'null'], minimum: 0, description: 'Optional sum of named monthly payroll deductions in cents.' }, monthlyDeductionItems: { type: 'array', maxItems: 20, description: 'Optional named payroll deductions.', items: { type: 'object', required: ['title', 'amountCents'], properties: { title: { type: 'string', minLength: 1, maxLength: 100 }, amountCents: { type: 'integer', minimum: 0 } } } }, netCalculationMode: { type: 'string', enum: ['manual', 'gross_minus_deductions'], description: 'Whether monthly net income is entered manually or calculated from gross income less deductions.' }, payingCompanySourceId: { type: ['string', 'null'], format: 'uuid', description: 'Optional active PJ source that pays this PF source.' } } } } } }, responses: { '201': { description: 'Income source created' }, '400': { description: 'Invalid request' }, '404': { description: 'Household not found' } } },
    },
    '/income-sources/{id}': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }],
      patch: { summary: 'Update a household income source', responses: { '200': { description: 'Income source updated' }, '400': { description: 'Invalid request' }, '404': { description: 'Resource not found' } } },
    },
      '/transactions': {
      get: { summary: 'List household transactions with period, responsible party, account, category, status, type, and payment-method filters', parameters: [{ name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'competence', in: 'query', schema: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$' } }, { name: 'responsibleParty', in: 'query', schema: { type: 'string', enum: ['he', 'she', 'shared'] } }, { name: 'accountId', in: 'query', schema: { type: 'string', format: 'uuid' } }, { name: 'categoryId', in: 'query', schema: { type: 'string', format: 'uuid' } }, { name: 'status', in: 'query', schema: { type: 'string', enum: ['planned', 'pending', 'paid', 'cancelled', 'carried_over'] } }, { name: 'type', in: 'query', schema: { type: 'string', enum: ['income', 'expense', 'transfer', 'contribution', 'withdrawal'] } }, { name: 'paymentMethod', in: 'query', schema: { type: 'string', enum: ['pix', 'food_benefit_card', 'credit_card', 'other'] } }], responses: { '200': { description: 'Transaction page' }, '401': { description: 'Authentication required' } } },
      post: { summary: 'Create an ordinary income or expense transaction or a non-ordinary Pix outflow', parameters: [{ name: 'Idempotency-Key', in: 'header', required: false, schema: { type: 'string', maxLength: 255 } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'description', 'type', 'amountCents', 'competence', 'responsibleParty', 'status'], properties: { paymentMethod: { type: ['string', 'null'], enum: ['pix', 'food_benefit_card', 'credit_card', 'other', null] } } } } } }, responses: { '201': { description: 'Transaction created' }, '400': { description: 'Invalid request' }, '409': { description: 'Idempotency key conflict' } } },
    },
    '/transactions/{id}': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }],
      patch: { summary: 'Update a transaction', parameters: [{ name: 'Idempotency-Key', in: 'header', required: false, schema: { type: 'string', maxLength: 255 } }], responses: { '200': { description: 'Transaction updated' }, '400': { description: 'Invalid request' }, '409': { description: 'Idempotency key conflict' } } },
      delete: { summary: 'Soft-delete a transaction', parameters: [{ name: 'Idempotency-Key', in: 'header', required: false, schema: { type: 'string', maxLength: 255 } }], responses: { '204': { description: 'Transaction soft-deleted' }, '404': { description: 'Resource not found' } } },
    },
    '/transactions/{id}/settle': {
      post: { summary: 'Settle a transaction using an explicit settlement timestamp and optional account selection', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'Idempotency-Key', in: 'header', required: false, schema: { type: 'string', maxLength: 255 } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['settledAt'], properties: { settledAt: { type: 'string', format: 'date-time' }, accountId: { type: 'string', format: 'uuid', description: 'Optional account to use when settling a transaction that has no account assigned' } } } } } }, responses: { '200': { description: 'Transaction settled' }, '400': { description: 'Invalid request' }, '404': { description: 'Resource not found' } } },
    },
    '/transactions/{id}/unsettle': {
      post: { summary: 'Reopen a paid transaction as pending and reverse its active account posting', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 255 } }], responses: { '200': { description: 'Transaction reopened as pending; account ledger entry reversed and history retained' }, '400': { description: 'Invalid request' }, '404': { description: 'Resource not found' }, '409': { description: 'Only paid transactions in open competences can be reopened' } } },
    },
    '/transactions/{id}/confirm': {
      post: { summary: 'Confirm a planned transaction before its accounting competence starts', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'Idempotency-Key', in: 'header', required: false, schema: { type: 'string', maxLength: 255 } }], responses: { '200': { description: 'Transaction confirmed as pending' }, '400': { description: 'Invalid request' }, '404': { description: 'Resource not found' }, '409': { description: 'Only planned transactions can be confirmed' } } },
    },
    '/transactions/{id}/cancel': {
      post: { summary: 'Cancel a transaction', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'Idempotency-Key', in: 'header', required: false, schema: { type: 'string', maxLength: 255 } }], responses: { '200': { description: 'Transaction cancelled' }, '404': { description: 'Resource not found' } } },
    },
    '/food-budget': {
      get: { summary: 'View recurring food benefit sources, their combined monthly budget, paid Food consumption, and alerts', parameters: [{ name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'competence', in: 'query', required: true, schema: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$' } }], responses: { '200': { description: 'Recurring sources active for the month, combined limit, paid Food consumption, available amount, and stored alerts' }, '400': { description: 'Invalid request' }, '401': { description: 'Authentication required' }, '404': { description: 'Household not found' } } },
      put: { summary: 'Set a legacy monthly Food limit when no named sources exist (administrator only)', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'competence', 'limitCents'] } } } }, responses: { '200': { description: 'Budget and stored alerts' }, '400': { description: 'Invalid request' }, '403': { description: 'Administrator role required' }, '404': { description: 'Household not found' }, '409': { description: 'Named benefit sources are already configured' } } },
    },
    '/food-budget/sources': {
      post: { summary: 'Add a recurring monthly food benefit source with a responsible party, effective from a competence (administrator only)', requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'competence', 'name', 'limitCents'], properties: { responsibleParty: { type: 'string', enum: ['he', 'she', 'shared'], default: 'shared' } } } } } }, responses: { '201': { description: 'Created source and updated combined monthly budget' }, '400': { description: 'Invalid request or combined limit overflow' }, '403': { description: 'Administrator role required' }, '404': { description: 'Household not found' }, '409': { description: 'Competence is closed' } } },
    },
    '/food-budget/sources/{id}': {
      patch: { summary: 'Edit a recurring monthly food benefit and its responsible party from a competence onward while preserving earlier months (administrator only)', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'competence', 'name', 'limitCents'], properties: { responsibleParty: { type: 'string', enum: ['he', 'she', 'shared'] } } } } } }, responses: { '200': { description: 'Updated source and combined monthly budget' }, '400': { description: 'Invalid request or combined limit overflow' }, '403': { description: 'Administrator role required' }, '404': { description: 'Source not found' }, '409': { description: 'Competence is closed' } } },
      delete: { summary: 'Remove a recurring monthly food benefit from a competence onward while preserving earlier months (administrator only)', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'competence'] } } } }, responses: { '200': { description: 'Removed source and recalculated combined monthly budget' }, '403': { description: 'Administrator role required' }, '404': { description: 'Source not found' }, '409': { description: 'Competence is closed' } } },
    },
    '/recurrences': {
      get: { summary: 'List household recurrence rules', parameters: [{ name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'status', in: 'query', schema: { type: 'string', enum: ['active', 'paused'] } }], responses: { '200': { description: 'Recurrence rules' }, '401': { description: 'Authentication required' }, '404': { description: 'Household not found' } } },
      post: { summary: 'Create a household recurrence rule', responses: { '201': { description: 'Rule created' }, '400': { description: 'Invalid request' }, '404': { description: 'Household not found' } } },
    },
    '/recurrences/{id}': {
      patch: { summary: 'Edit or pause a recurrence rule and reconcile future occurrences', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }], responses: { '200': { description: 'Rule updated; incompatible future occurrences are cancelled with audit' }, '400': { description: 'Invalid request' }, '404': { description: 'Rule not found' }, '409': { description: 'Same-day occurrence confirmation required' } } },
      delete: { summary: 'Soft-delete a recurrence rule while preserving its generated transactions and audit history', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'Idempotency-Key', in: 'header', required: false, schema: { type: 'string', maxLength: 255 } }], responses: { '204': { description: 'Rule deleted; existing transactions and history were preserved' }, '400': { description: 'Invalid request' }, '404': { description: 'Rule not found' } } },
    },
    '/recurrences/{id}/occurrences': {
      get: { summary: 'List paginated occurrence history for a household recurrence rule', parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 20 } },
        { name: 'cursorDate', in: 'query', schema: { type: 'string', format: 'date' } },
        { name: 'cursorId', in: 'query', schema: { type: 'string', format: 'uuid' } },
      ], responses: { '200': { description: 'Chronological occurrence history page and an optional keyset cursor' }, '400': { description: 'Invalid request' }, '401': { description: 'Authentication required' }, '404': { description: 'Household or recurrence rule not found' } } },
    },
    '/recurrences/{id}/occurrences/{occurrenceId}/audit': {
      get: { summary: 'List paginated audit events for one household recurrence occurrence', parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'occurrenceId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 20 } },
        { name: 'cursorCreatedAt', in: 'query', schema: { type: 'string', format: 'date-time' } },
        { name: 'cursorId', in: 'query', schema: { type: 'string', format: 'uuid' } },
      ], responses: { '200': { description: 'Chronological audit event page with previous and subsequent snapshots' }, '400': { description: 'Invalid request' }, '401': { description: 'Authentication required' }, '404': { description: 'Household or recurrence occurrence not found' } } },
    },
    '/installment-plans': {
      get: { summary: 'List household installment plans', parameters: [
        { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50 } },
        { name: 'cursorCreatedAt', in: 'query', schema: { type: 'string', format: 'date-time' } },
        { name: 'cursorId', in: 'query', schema: { type: 'string', format: 'uuid' } },
      ], responses: { '200': { description: 'Installment plan page' }, '400': { description: 'Invalid request' }, '404': { description: 'Household not found' } } },
      post: { summary: 'Create a household installment plan and its transactions', parameters: [
        { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 255 } },
      ], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: [
        'householdId', 'description', 'totalAmountCents', 'installmentCount', 'firstDueDate', 'responsibleParty', 'initialStatus',
        'purchaseDate',
      ] } } } }, responses: { '201': { description: 'Plan and installments created atomically' }, '400': { description: 'Invalid request' }, '404': { description: 'Household not found' }, '409': { description: 'Idempotency key conflict' } } },
    },
    '/installment-plans/{id}': {
      get: { summary: 'View an installment plan and its numbered transactions', parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
      ], responses: { '200': { description: 'Plan and bounded installment history' }, '400': { description: 'Invalid request' }, '404': { description: 'Household or plan not found' } } },
      patch: { summary: 'Change the installment plan total and rebalance unpaid installments', parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 255 } },
      ], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['totalAmountCents'] } } } },
      responses: { '200': { description: 'New total and updated allocation; paid and individually adjusted rows are preserved' }, '400': { description: 'Invalid request' }, '404': { description: 'Plan not found' }, '409': { description: 'Protected amounts cannot fit the new total' } } },
      delete: { summary: 'Permanently delete an installment plan and all linked financial history', parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 255 } },
      ], responses: { '204': { description: 'Plan, installments, transaction/account postings, and related audit history permanently deleted' }, '409': { description: 'Plan affects closed or linked financial history' }, '404': { description: 'Plan not found' } } },
    },
    '/installment-plans/{id}/audit': {
      get: { summary: 'List paginated plan and installment audit history', parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 20 } },
        { name: 'cursorCreatedAt', in: 'query', schema: { type: 'string', format: 'date-time' } },
        { name: 'cursorId', in: 'query', schema: { type: 'string', format: 'uuid' } },
      ], responses: { '200': { description: 'Bounded audit events page' }, '400': { description: 'Invalid request' }, '404': { description: 'Household or plan not found' } } },
    },
    '/installment-plans/{id}/cancel': {
      post: { summary: 'Cancel future unpaid installments while preserving settled rows', parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 255 } },
      ], responses: { '200': { description: 'Plan cancelled; only future planned or pending installments are cancelled' }, '400': { description: 'Invalid request' }, '404': { description: 'Plan not found' }, '409': { description: 'Plan is not active' } } },
    },
    '/installment-plans/{id}/installments/{occurrenceId}': {
      patch: { summary: 'Adjust a future unpaid installment due date or accounting competence', parameters: [
        { name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'occurrenceId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'Idempotency-Key', in: 'header', required: false, schema: { type: 'string', maxLength: 255 } },
      ], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', properties: {
        dueDate: { type: 'string', format: 'date' }, competence: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$' },
        amountCents: { type: 'integer', minimum: 1 }, editScope: { type: 'string', enum: ['occurrence', 'series'] },
      } } } } }, responses: { '200': { description: 'Adjusted installment with fixed allocation rules and audit history' }, '400': { description: 'Invalid request' }, '404': { description: 'Installment not found' }, '409': { description: 'Installment is not eligible for adjustment' } } },
    },
    '/vault': {
      get: { summary: 'List paginated Vault movements and the completed reserve balance', parameters: [
        { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50 } },
        { name: 'cursorCreatedAt', in: 'query', schema: { type: 'string', format: 'date-time' } },
        { name: 'cursorId', in: 'query', schema: { type: 'string', format: 'uuid' } },
      ], responses: { '200': { description: 'Vault balance and movement history; excludes planned, cancelled, and reversed movements from the balance' }, '400': { description: 'Invalid request' }, '404': { description: 'Household not found' } } },
      post: { summary: 'Create a planned or completed Vault movement', parameters: [{ name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 255 } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'description', 'direction', 'amountCents', 'movementDate', 'status'] } } } }, responses: { '201': { description: 'Vault movement recorded' }, '400': { description: 'Invalid request or a completed movement lacks an account' }, '404': { description: 'Household not found' }, '409': { description: 'Idempotency key conflict' } } },
    },
    '/vault/movements/{id}/complete': {
      post: { summary: 'Complete a planned Vault movement with its required financial account', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 255 } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'accountId'] } } } }, responses: { '200': { description: 'Movement completed' }, '400': { description: 'Invalid request' }, '404': { description: 'Movement not found' }, '409': { description: 'Movement is not planned' } } },
    },
    '/vault/movements/{id}/cancel': {
      post: { summary: 'Cancel a planned Vault movement without deleting its history', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 255 } }], responses: { '200': { description: 'Movement cancelled' }, '404': { description: 'Movement not found' }, '409': { description: 'Only planned movements can be cancelled' } } },
    },
    '/vault/movements/{id}/reverse': {
      post: { summary: 'Reverse a completed Vault movement and record the reason', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 255 } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'reason'] } } } }, responses: { '200': { description: 'Movement reversed; its balance impact is removed' }, '404': { description: 'Movement not found' }, '409': { description: 'Only completed movements can be reversed' } } },
    },
    '/vault/movements/{id}/remove': {
      post: { summary: 'Permanently remove a Vault movement, related account postings, and their audit history', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 255 } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId'] } } } }, responses: { '200': { description: 'Movement and related history permanently removed' }, '400': { description: 'Invalid request' }, '404': { description: 'Movement not found' }, '409': { description: 'Movement affects a closed competence' } } },
    },
    '/vault/movements/{id}/audit': {
      get: { summary: 'List paginated audit events for one Vault movement', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 20 } }, { name: 'cursorCreatedAt', in: 'query', schema: { type: 'string', format: 'date-time' } }, { name: 'cursorId', in: 'query', schema: { type: 'string', format: 'uuid' } }], responses: { '200': { description: 'Movement audit history page' }, '400': { description: 'Invalid request' }, '404': { description: 'Household not found' } } },
    },
    '/fund-pix': {
      get: { summary: 'List household loans and repayment history', parameters: [
        { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50 } },
        { name: 'cursorCreatedAt', in: 'query', schema: { type: 'string', format: 'date-time' } },
        { name: 'cursorId', in: 'query', schema: { type: 'string', format: 'uuid' } },
      ], responses: { '200': { description: 'Outstanding loan principal and repayment history; overdue is derived from due date and the remaining principal' }, '400': { description: 'Invalid request' }, '404': { description: 'Household not found' } } },
      post: { summary: 'Record an actual loan advance with its required source account', parameters: [{ name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 255 } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'description', 'counterpartyName', 'principalCents', 'advanceDate', 'dueDate', 'sourceAccountId'] } } } }, responses: { '201': { description: 'Loan advance and receivable created; principal is not ordinary income or expense' }, '400': { description: 'Invalid request or account' }, '404': { description: 'Household not found' }, '409': { description: 'Idempotency key conflict' } } },
    },
    '/fund-pix/{id}': {
      patch: { summary: 'Correct every field of an active advance with audited account posting reversals and replacements', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 255 } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'description', 'counterpartyName', 'principalCents', 'advanceDate', 'dueDate', 'sourceAccountId'] } } } }, responses: { '200': { description: 'Advance corrected; paid repayments preserved' }, '400': { description: 'Invalid account or request' }, '404': { description: 'Advance not found' }, '409': { description: 'Principal below received repayments, closed competence, or cancelled advance' } } },
    },
    '/fund-pix/{id}/repayments': {
      post: { summary: 'Record a repayment that has actually been received', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 255 } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'amountCents', 'paidAt', 'destinationAccountId'], properties: { paidAt: { type: 'string', format: 'date' } } } } } }, responses: { '201': { description: 'Repayment and receivable reduction recorded atomically; overpayment is rejected' }, '400': { description: 'Invalid request or destination account' }, '404': { description: 'Advance not found' }, '409': { description: 'Repayment exceeds principal or the advance is closed' } } },
    },
    '/fund-pix/{id}/repayments/{repaymentId}/reverse': {
      post: { summary: 'Reverse a received repayment while preserving audit history', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'repaymentId', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 255 } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'reason'] } } } }, responses: { '200': { description: 'Repayment reversed; principal is restored and the destination-account impact is removed' }, '404': { description: 'Advance or repayment not found' }, '409': { description: 'Only a received repayment can be reversed' } } },
    },
    '/fund-pix/{id}/cancel': {
      post: { summary: 'Cancel an advance without deleting its history', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 255 } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'reason'] } } } }, responses: { '200': { description: 'Advance cancelled; its account impact is removed' }, '404': { description: 'Advance not found' }, '409': { description: 'Received repayments must be reversed first' } } },
    },
    '/fund-pix/{id}/remove': {
      post: { summary: 'Permanently remove a loan, repayments, audit events, and account postings', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 255 } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId'] } } } }, responses: { '200': { description: 'Loan and associated financial history permanently removed' }, '400': { description: 'Invalid request' }, '404': { description: 'Loan not found' }, '409': { description: 'A related competence is closed and must be reopened first' } } },
    },
    '/fund-pix/{id}/audit': {
      get: { summary: 'List paginated advance and repayment audit events', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 20 } }, { name: 'cursorCreatedAt', in: 'query', schema: { type: 'string', format: 'date-time' } }, { name: 'cursorId', in: 'query', schema: { type: 'string', format: 'uuid' } }], responses: { '200': { description: 'Combined advance and repayment audit history page' }, '400': { description: 'Invalid request' }, '404': { description: 'Advance not found' } } },
    },
    '/investments': {
      get: { summary: 'View the opening, consolidated balance, and paginated investment movements', parameters: [
        { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
        { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50 } },
        { name: 'cursorCreatedAt', in: 'query', schema: { type: 'string', format: 'date-time' } },
        { name: 'cursorId', in: 'query', schema: { type: 'string', format: 'uuid' } },
      ], responses: { '200': { description: 'Opening, balance, and movement history; balance is null without an opening' }, '400': { description: 'Invalid request' }, '404': { description: 'Household not found' }, '422': { description: 'Unsafe investment amount' } } },
    },
    '/investments/opening': {
      post: { summary: 'Create the one immutable household investment opening', parameters: [{ name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 255 } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'asOfDate', 'balanceCents'] } } } }, responses: { '201': { description: 'Opening created' }, '400': { description: 'Invalid request' }, '404': { description: 'Household not found' }, '409': { description: 'Opening already exists or idempotency key conflicts' } } },
    },
    '/investments/movements': {
      post: { summary: 'Record an actual contribution, withdrawal, or signed valuation adjustment', parameters: [{ name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 255 } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'kind', 'amountCents', 'movementDate', 'reason'] } } } }, responses: { '201': { description: 'Audited movement recorded' }, '400': { description: 'Invalid request or household account' }, '404': { description: 'Household not found' }, '409': { description: 'Opening absent, daily balance negative, or idempotency key conflict' }, '422': { description: 'Unsafe investment balance' } } },
    },
    '/investments/movements/{id}/reverse': {
      post: { summary: 'Reverse a completed investment movement with an audited reason', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 255 } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'reason'] } } } }, responses: { '200': { description: 'Movement reversed without deletion' }, '400': { description: 'Invalid request' }, '404': { description: 'Movement not found' }, '409': { description: 'Already reversed or reversal would invalidate a daily balance' }, '422': { description: 'Unsafe investment balance' } } },
    },
    '/investments/movements/{id}/complete': {
      post: { summary: 'Complete a planned investment movement and apply its account posting', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'Idempotency-Key', in: 'header', required: true, schema: { type: 'string', maxLength: 255 } }], requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId'], properties: { householdId: { type: 'string', format: 'uuid' }, accountId: { type: 'string', format: 'uuid' } } } } } }, responses: { '200': { description: 'Movement completed with an audited account posting' }, '400': { description: 'Invalid request or missing account' }, '404': { description: 'Movement not found' }, '409': { description: 'Movement changed or account posting rejected' } } },
    },
    '/investments/movements/{id}/audit': {
      get: { summary: 'List paginated audit history for a household investment movement', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } }, { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 20 } }, { name: 'cursorCreatedAt', in: 'query', schema: { type: 'string', format: 'date-time' } }, { name: 'cursorId', in: 'query', schema: { type: 'string', format: 'uuid' } }], responses: { '200': { description: 'Movement audit page' }, '400': { description: 'Invalid request' }, '404': { description: 'Household or movement not found' } } },
    },
    '/dashboard/monthly': {
      get: {
        summary: 'Read realized and forecast monthly household flows and period-end patrimonial balances',
        parameters: [
          { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'competence', in: 'query', required: true, schema: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$' } },
        ],
        responses: {
          '200': { description: 'Paid ordinary flows, separate planned and pending ordinary forecast buckets, projected totals, actual-only Food and Pix indicators, and period-end household investment balance from the dated opening and effective movements' },
          '400': { description: 'Invalid or duplicate query parameter' },
          '401': { description: 'Authentication required' },
          '404': { description: 'Household not found' },
          '422': { description: 'Calculated cents exceed the supported safe integer range' },
        },
      },
    },
    '/monthly-close/preview': {
      get: {
        summary: 'Read a household monthly-close preview without changing financial state',
        parameters: [
          { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'competence', in: 'query', required: true, schema: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$' } },
        ],
        responses: {
          '200': { description: 'Ordinary paid totals and status items, verified account and patrimonial balances, Food budget, and explicit close blockers' },
          '400': { description: 'Invalid or duplicate query parameter' },
          '401': { description: 'Authentication required' },
          '404': { description: 'Household not found' },
          '422': { description: 'Calculated cents exceed the supported safe integer range' },
        },
      },
    },
    '/monthly-close/decisions': {
      post: {
        summary: 'Resolve a planned or pending ordinary item for monthly close with audited transitions',
        parameters: [{ name: 'Idempotency-Key', in: 'header', required: false,
          schema: { type: 'string', maxLength: 255 } }],
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object',
          required: ['householdId', 'transactionId', 'competence', 'action'],
          properties: { householdId: { type: 'string', format: 'uuid' },
            transactionId: { type: 'string', format: 'uuid' },
            competence: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$' },
            action: { type: 'string', enum: ['confirm', 'pay', 'cancel', 'carry_over'] },
            settledAt: { type: 'string', format: 'date-time', description: 'Required only for pay' } },
        } } } },
        responses: { '200': { description: 'Audited decision; confirmation remains a pending close blocker' },
          '400': { description: 'Invalid decision' }, '401': { description: 'Authentication required' },
          '404': { description: 'Household or transaction not found' },
          '409': { description: 'Transaction is ineligible or an idempotency key conflicts' } },
      },
    },
    '/monthly-close/close': {
      post: {
        summary: 'Atomically close a ready household competence and append an immutable snapshot revision',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'competence'], properties: {
          householdId: { type: 'string', format: 'uuid' }, competence: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$' },
        } } } } },
        responses: { '201': { description: 'Immutable monthly close revision with captured preview snapshot' },
          '400': { description: 'Invalid close request' }, '401': { description: 'Authentication required' },
          '404': { description: 'Household not found' }, '409': { description: 'Unresolved blockers or already closed competence' } },
      },
    },
    '/monthly-close/reopen': {
      post: {
        summary: 'Reopen the latest closed revision with an audited reason (active administrator only)',
        requestBody: { required: true, content: { 'application/json': { schema: { type: 'object', required: ['householdId', 'competence', 'reason'], properties: {
          householdId: { type: 'string', format: 'uuid' }, competence: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$' }, reason: { type: 'string', minLength: 1, maxLength: 2000 },
        } } } } },
        responses: { '200': { description: 'Audited reopen event; previous immutable snapshot remains available' },
          '400': { description: 'Invalid request or blank reason' }, '401': { description: 'Authentication required' },
          '403': { description: 'Active administrator membership required' }, '404': { description: 'Household not found' },
          '409': { description: 'Competence is not currently closed' } },
      },
    },
    '/monthly-close/revisions': {
      get: {
        summary: 'List immutable monthly close revisions and their audited reopen events',
        parameters: [
          { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'competence', in: 'query', required: true, schema: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$' } },
        ],
        responses: { '200': { description: 'Newest-first immutable snapshot and reopen history' },
          '400': { description: 'Invalid or duplicate query parameter' }, '401': { description: 'Authentication required' },
          '404': { description: 'Household not found' } },
      },
    },
    '/dashboard/annual': {
      get: {
        summary: 'Read twelve months of realized and forecast flows, annual totals, and consolidated investment balance history',
        parameters: [
          { name: 'householdId', in: 'query', required: true, schema: { type: 'string', format: 'uuid' } },
          { name: 'year', in: 'query', required: true, schema: { type: 'string', pattern: '^[1-9]\\d{3}$' } },
          { name: 'responsibleParty', in: 'query', schema: { type: 'string', enum: ['he', 'she', 'shared'] } },
          { name: 'accountId', in: 'query', schema: { type: 'string', format: 'uuid' } },
          { name: 'categoryId', in: 'query', schema: { type: 'string', format: 'uuid' } },
        ],
        responses: {
          '200': { description: 'Paid and projected ordinary flows use the requested filters; investmentBalanceByCompetence contains twelve nullable period-end household stock balances, consolidated and unfiltered, with the December value matching yearEndBalances' },
          '400': { description: 'Invalid or duplicate query parameter' },
          '401': { description: 'Authentication required' },
          '404': { description: 'Household or filter not found' },
          '422': { description: 'Calculated cents exceed the supported safe integer range' },
        },
      },
    },
  },
} as const;

export function GET(): Response {
  return Response.json(specification);
}
