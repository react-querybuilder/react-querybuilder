import { defaultPlaceholderFieldName, defaultPlaceholderOperatorName } from '../../../defaults';
import type {
  DefaultOperatorName,
  DefaultRuleGroupType,
  DefaultRuleGroupTypeIC,
  RuleGroupDiagnosticsResult,
  RuleGroupICDiagnosticsResult,
  RuleDiagnosticsResult,
  ValidationMap,
} from '../../../types';
import { convertToIC } from '../../convertQuery';
import { formatQuery } from '../formatQuery';

const validQuery: DefaultRuleGroupType = {
  id: 'g-root',
  combinator: 'and',
  rules: [
    { id: 'r-1', field: 'firstName', operator: '=', value: 'Steve' },
    { id: 'r-2', field: 'age', operator: '>', value: 26 },
  ],
};

const nestedQuery: DefaultRuleGroupType = {
  id: 'g-root',
  combinator: 'and',
  rules: [
    { id: 'r-1', field: 'firstName', operator: '=', value: 'Steve' },
    {
      id: 'g-sub',
      combinator: 'or',
      rules: [
        { id: 'r-2', field: 'age', operator: '>', value: 26 },
        { id: 'r-3', field: 'job', operator: '=', value: 'Programmer' },
      ],
    },
  ],
};

describe('formatQuery("diagnostics")', () => {
  describe('top-level shape', () => {
    it('returns query, diagnostics, stats, and fieldSummary', () => {
      const result = formatQuery(validQuery, 'diagnostics');
      expect(result).toHaveProperty('query');
      expect(result).toHaveProperty('diagnostics');
      expect(result).toHaveProperty('stats');
      expect(result).toHaveProperty('fieldSummary');
    });

    it('accepts format as an option object', () => {
      const result = formatQuery(validQuery, { format: 'diagnostics' });
      expect(result.query.valid).toBe(true);
    });
  });

  describe('query annotation', () => {
    it('marks a valid query as valid', () => {
      const result = formatQuery(validQuery, 'diagnostics');
      expect(result.query.valid).toBe(true);
      expect(result.query.rules).toHaveLength(2);
      expect(result.query.rules[0]).toMatchObject({ valid: true, field: 'firstName' });
      expect(result.query.rules[1]).toMatchObject({ valid: true, field: 'age' });
      expect(result.query).not.toHaveProperty('reasons');
      expect(result.query.rules[0]).not.toHaveProperty('reasons');
    });

    it('marks placeholder fields as invalid', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [
          { id: 'r-1', field: defaultPlaceholderFieldName, operator: '=', value: 'test' },
          { id: 'r-2', field: 'firstName', operator: '=', value: 'Steve' },
        ],
      };
      const result = formatQuery(query, 'diagnostics');
      expect(result.query.valid).toBe(false);
      expect(result.query.rules[0]).toMatchObject({ valid: false });
      expect(result.query.rules[1]).toMatchObject({ valid: true });
    });

    it('marks placeholder operators as invalid', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [
          {
            id: 'r-1',
            field: 'firstName',
            operator: defaultPlaceholderOperatorName as unknown as DefaultOperatorName,
            value: 'test',
          },
        ],
      };
      const result = formatQuery(query, 'diagnostics');
      expect(result.query.valid).toBe(false);
      expect(result.query.rules[0]).toMatchObject({ valid: false });
    });

    it('marks placeholder values as invalid when placeholderValueName is set', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'firstName', operator: '=', value: '~' }],
      };
      const result = formatQuery(query, { format: 'diagnostics', placeholderValueName: '~' });
      expect(result.query.valid).toBe(false);
      expect(result.query.rules[0]).toMatchObject({ valid: false });
    });

    it('marks muted rules as invalid', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [
          { id: 'r-1', field: 'firstName', operator: '=', value: 'Steve', muted: true },
          { id: 'r-2', field: 'age', operator: '>', value: 26 },
        ],
      };
      const result = formatQuery(query, 'diagnostics');
      expect(result.query.valid).toBe(false);
      expect(result.query.rules[0]).toMatchObject({ valid: false, muted: true });
      expect(result.query.rules[1]).toMatchObject({ valid: true });
    });

    it('marks muted groups as invalid', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [
          {
            id: 'g-sub',
            combinator: 'or',
            rules: [{ id: 'r-1', field: 'age', operator: '>', value: 26 }],
            muted: true,
          },
        ],
      };
      const result = formatQuery(query, 'diagnostics');
      expect(result.query.valid).toBe(false);
      const subGroup = result.query.rules[0] as RuleGroupDiagnosticsResult;
      expect(subGroup.valid).toBe(false);
    });

    it('handles empty groups', () => {
      const query: DefaultRuleGroupType = { id: 'g-root', combinator: 'and', rules: [] };
      const result = formatQuery(query, 'diagnostics');
      expect(result.query.valid).toBe(true);
      expect(result.query.rules).toHaveLength(0);
    });

    it('bubbles validity up through nested groups', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [
          { id: 'r-1', field: 'firstName', operator: '=', value: 'Steve' },
          {
            id: 'g-sub',
            combinator: 'or',
            rules: [
              { id: 'r-2', field: defaultPlaceholderFieldName, operator: '=', value: 'test' },
            ],
          },
        ],
      };
      const result = formatQuery(query, 'diagnostics');
      expect(result.query.valid).toBe(false);
      expect(result.query.rules[0]).toMatchObject({ valid: true });
      const subGroup = result.query.rules[1] as RuleGroupDiagnosticsResult;
      expect(subGroup.valid).toBe(false);
      expect(subGroup.rules[0]).toMatchObject({ valid: false });
    });

    it('preserves original rule properties', () => {
      const result = formatQuery(nestedQuery, 'diagnostics');
      expect(result.query.id).toBe('g-root');
      expect(result.query.combinator).toBe('and');
      expect(result.query.rules[0]).toMatchObject({
        id: 'r-1',
        field: 'firstName',
        operator: '=',
        value: 'Steve',
      });
      const subGroup = result.query.rules[1] as RuleGroupDiagnosticsResult;
      expect(subGroup.id).toBe('g-sub');
      expect(subGroup.combinator).toBe('or');
    });

    it('handles the not property on groups', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        not: true,
        rules: [{ id: 'r-1', field: 'firstName', operator: '=', value: 'Steve' }],
      };
      const result = formatQuery(query, 'diagnostics');
      expect(result.query.valid).toBe(true);
      expect(result.query.not).toBe(true);
    });

    it('handles mixed valid and invalid rules', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [
          { id: 'r-1', field: 'firstName', operator: '=', value: 'Steve' },
          { id: 'r-2', field: defaultPlaceholderFieldName, operator: '=', value: '' },
          { id: 'r-3', field: 'age', operator: '>', value: 26 },
          { id: 'r-4', field: 'job', operator: '=', value: 'Dev', muted: true },
        ],
      };
      const result = formatQuery(query, 'diagnostics');
      expect(result.query.valid).toBe(false);
      expect(result.query.rules[0]).toMatchObject({ valid: true });
      expect(result.query.rules[1]).toMatchObject({ valid: false });
      expect(result.query.rules[2]).toMatchObject({ valid: true });
      expect(result.query.rules[3]).toMatchObject({ valid: false });
    });

    it('handles deeply nested groups', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [
          {
            id: 'g-1',
            combinator: 'or',
            rules: [
              {
                id: 'g-2',
                combinator: 'and',
                rules: [
                  { id: 'r-1', field: 'firstName', operator: '=', value: 'Steve' },
                  { id: 'r-2', field: defaultPlaceholderFieldName, operator: '=', value: '' },
                ],
              },
            ],
          },
        ],
      };
      const result = formatQuery(query, 'diagnostics');
      expect(result.query.valid).toBe(false);
      const g1 = result.query.rules[0] as RuleGroupDiagnosticsResult;
      expect(g1.valid).toBe(false);
      const g2 = g1.rules[0] as RuleGroupDiagnosticsResult;
      expect(g2.valid).toBe(false);
      expect(g2.rules[0]).toMatchObject({ valid: true });
      expect(g2.rules[1]).toMatchObject({ valid: false });
    });

    it('handles groups without id', () => {
      const query: DefaultRuleGroupType = {
        combinator: 'and',
        rules: [{ field: 'firstName', operator: '=', value: 'Steve', muted: true }],
      };
      const result = formatQuery(query, 'diagnostics');
      expect(result.query.valid).toBe(false);
      const mutedDiag = result.diagnostics.find(d => d.code === 'MUTED');
      expect(mutedDiag).toBeDefined();
      expect(mutedDiag!.id).toBe('');
    });

    it('handles muted groups without id', () => {
      const query = {
        combinator: 'and',
        rules: [
          { combinator: 'or', muted: true, rules: [{ field: 'age', operator: '>', value: 26 }] },
        ],
      } as DefaultRuleGroupType;
      const result = formatQuery(query, 'diagnostics');
      expect(result.query.valid).toBe(false);
      const mutedGroupDiag = result.diagnostics.find(
        d => d.code === 'MUTED' && d.message === 'Group is muted'
      );
      expect(mutedGroupDiag).toBeDefined();
      expect(mutedGroupDiag!.id).toBe('');
    });

    it('handles group-level validator returning bare false (no reasons)', () => {
      const validator = (): ValidationMap => ({ 'g-sub': false });
      const result = formatQuery(nestedQuery, { format: 'diagnostics', validator });
      expect(result.query.valid).toBe(false);
      const groupDiag = result.diagnostics.find(
        d => d.id === 'g-sub' && d.code === 'CUSTOM_VALIDATOR'
      );
      expect(groupDiag).toBeDefined();
      expect(groupDiag!.message).toBe('Group failed validation');
    });

    it('handles group-level validator returning { valid: false } without reasons on an id-less group', () => {
      const query = {
        combinator: 'and',
        rules: [{ field: 'firstName', operator: '=', value: 'Steve' }],
      } as DefaultRuleGroupType;
      const validator = (): ValidationMap => ({ '': { valid: false } });
      const result = formatQuery(query, { format: 'diagnostics', validator });
      const groupDiag = result.diagnostics.find(
        d => d.code === 'CUSTOM_VALIDATOR' && d.message === 'Group failed validation'
      );
      expect(groupDiag).toBeDefined();
      expect(groupDiag!.id).toBe('');
    });

    it('handles query-level validator returning bare false for a rule (no reasons)', () => {
      const validator = (): ValidationMap => ({ 'r-1': false });
      const result = formatQuery(validQuery, { format: 'diagnostics', validator });
      const ruleDiag = result.diagnostics.find(
        d => d.id === 'r-1' && d.code === 'CUSTOM_VALIDATOR'
      );
      expect(ruleDiag).toBeDefined();
      expect(ruleDiag!.message).toBe('Rule failed validation');
    });

    it('handles query-level validator returning { valid: false } without reasons for a rule', () => {
      const validator = (): ValidationMap => ({ 'r-1': { valid: false } });
      const result = formatQuery(validQuery, { format: 'diagnostics', validator });
      const ruleDiag = result.diagnostics.find(
        d => d.id === 'r-1' && d.code === 'CUSTOM_VALIDATOR'
      );
      expect(ruleDiag).toBeDefined();
      expect(ruleDiag!.message).toBe('Rule failed validation');
    });
  });

  describe('path and level', () => {
    it('assigns path [] and level 0 to the root group', () => {
      const result = formatQuery(validQuery, 'diagnostics');
      expect(result.query.path).toEqual([]);
      expect(result.query.level).toBe(0);
    });

    it('assigns correct path and level to rules', () => {
      const result = formatQuery(validQuery, 'diagnostics');
      const r1 = result.query.rules[0] as RuleDiagnosticsResult;
      const r2 = result.query.rules[1] as RuleDiagnosticsResult;
      expect(r1.path).toEqual([0]);
      expect(r1.level).toBe(1);
      expect(r2.path).toEqual([1]);
      expect(r2.level).toBe(1);
    });

    it('assigns correct path and level in nested groups', () => {
      const result = formatQuery(nestedQuery, 'diagnostics');
      const subGroup = result.query.rules[1] as RuleGroupDiagnosticsResult;
      expect(subGroup.path).toEqual([1]);
      expect(subGroup.level).toBe(1);
      const r2 = subGroup.rules[0] as RuleDiagnosticsResult;
      expect(r2.path).toEqual([1, 0]);
      expect(r2.level).toBe(2);
      const r3 = subGroup.rules[1] as RuleDiagnosticsResult;
      expect(r3.path).toEqual([1, 1]);
      expect(r3.level).toBe(2);
    });

    it('assigns correct path with independent combinators', () => {
      const icQuery: DefaultRuleGroupTypeIC = convertToIC(validQuery);
      const result = formatQuery(icQuery, 'diagnostics');
      const r1 = result.query.rules[0] as RuleDiagnosticsResult;
      expect(r1.path).toEqual([0]);
      expect(result.query.rules[1]).toBe('and');
      const r2 = result.query.rules[2] as RuleDiagnosticsResult;
      expect(r2.path).toEqual([2]);
      expect(r2.level).toBe(1);
    });
  });

  describe('diagnostics array', () => {
    it('returns empty diagnostics for a valid query', () => {
      const result = formatQuery(validQuery, 'diagnostics');
      expect(result.diagnostics).toEqual([]);
    });

    it('includes PLACEHOLDER_FIELD diagnostic', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: defaultPlaceholderFieldName, operator: '=', value: 'test' }],
      };
      const result = formatQuery(query, 'diagnostics');
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ id: 'r-1', code: 'PLACEHOLDER_FIELD', source: 'placeholder' })
      );
    });

    it('includes PLACEHOLDER_OPERATOR diagnostic', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [
          {
            id: 'r-1',
            field: 'firstName',
            operator: defaultPlaceholderOperatorName as unknown as DefaultOperatorName,
            value: 'test',
          },
        ],
      };
      const result = formatQuery(query, 'diagnostics');
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ id: 'r-1', code: 'PLACEHOLDER_OPERATOR', source: 'placeholder' })
      );
    });

    it('includes PLACEHOLDER_VALUE diagnostic', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'firstName', operator: '=', value: '~' }],
      };
      const result = formatQuery(query, { format: 'diagnostics', placeholderValueName: '~' });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ id: 'r-1', code: 'PLACEHOLDER_VALUE', source: 'placeholder' })
      );
    });

    it('includes MUTED diagnostic for rules', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'firstName', operator: '=', value: 'Steve', muted: true }],
      };
      const result = formatQuery(query, 'diagnostics');
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ id: 'r-1', code: 'MUTED', source: 'muted' })
      );
    });

    it('includes MUTED diagnostic for groups', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [
          {
            id: 'g-sub',
            combinator: 'or',
            rules: [{ id: 'r-1', field: 'age', operator: '>', value: 26 }],
            muted: true,
          },
        ],
      };
      const result = formatQuery(query, 'diagnostics');
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ id: 'g-sub', code: 'MUTED', source: 'muted' })
      );
    });

    it('includes CUSTOM_VALIDATOR diagnostics from query-level validator', () => {
      const validator = (): ValidationMap => ({
        'r-1': { valid: false, reasons: ['Name is required'] },
        'r-2': true,
      });
      const result = formatQuery(validQuery, { format: 'diagnostics', validator });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ id: 'r-1', code: 'CUSTOM_VALIDATOR', source: 'query-validator' })
      );
    });

    it('includes CUSTOM_VALIDATOR diagnostics from field-level validator', () => {
      const result = formatQuery(validQuery, {
        format: 'diagnostics',
        fields: [
          { name: 'firstName', label: 'First Name', validator: () => false },
          { name: 'age', label: 'Age' },
        ],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ id: 'r-1', code: 'CUSTOM_VALIDATOR', source: 'field-validator' })
      );
    });

    it('includes path in diagnostic entries', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [
          { id: 'r-1', field: 'firstName', operator: '=', value: 'Steve' },
          {
            id: 'g-sub',
            combinator: 'or',
            rules: [
              { id: 'r-2', field: defaultPlaceholderFieldName, operator: '=', value: 'test' },
            ],
          },
        ],
      };
      const result = formatQuery(query, 'diagnostics');
      const diagnostic = result.diagnostics.find(d => d.id === 'r-2');
      expect(diagnostic).toBeDefined();
      expect(diagnostic!.path).toEqual([1, 0]);
    });
  });

  describe('stats', () => {
    it('counts rules and groups correctly', () => {
      const result = formatQuery(nestedQuery, 'diagnostics');
      expect(result.stats).toEqual({
        totalRules: 3,
        totalGroups: 2,
        validRules: 3,
        invalidRules: 0,
        validGroups: 2,
        invalidGroups: 0,
      });
    });

    it('counts invalid rules and groups', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [
          { id: 'r-1', field: defaultPlaceholderFieldName, operator: '=', value: 'test' },
          { id: 'r-2', field: 'age', operator: '>', value: 26 },
        ],
      };
      const result = formatQuery(query, 'diagnostics');
      expect(result.stats.totalRules).toBe(2);
      expect(result.stats.validRules).toBe(1);
      expect(result.stats.invalidRules).toBe(1);
      expect(result.stats.invalidGroups).toBe(1);
    });

    it('returns zero counts for empty groups', () => {
      const query: DefaultRuleGroupType = { id: 'g-root', combinator: 'and', rules: [] };
      const result = formatQuery(query, 'diagnostics');
      expect(result.stats).toEqual({
        totalRules: 0,
        totalGroups: 1,
        validRules: 0,
        invalidRules: 0,
        validGroups: 1,
        invalidGroups: 0,
      });
    });
  });

  describe('fieldSummary', () => {
    it('counts rules per field', () => {
      const result = formatQuery(nestedQuery, 'diagnostics');
      expect(result.fieldSummary).toEqual({
        firstName: { ruleCount: 1, invalidCount: 0 },
        age: { ruleCount: 1, invalidCount: 0 },
        job: { ruleCount: 1, invalidCount: 0 },
      });
    });

    it('counts invalid rules per field', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [
          { id: 'r-1', field: 'firstName', operator: '=', value: 'Steve' },
          { id: 'r-2', field: 'firstName', operator: '=', value: 'Bob', muted: true },
          { id: 'r-3', field: 'age', operator: '>', value: 26 },
        ],
      };
      const result = formatQuery(query, 'diagnostics');
      expect(result.fieldSummary.firstName).toEqual({ ruleCount: 2, invalidCount: 1 });
      expect(result.fieldSummary.age).toEqual({ ruleCount: 1, invalidCount: 0 });
    });

    it('includes placeholder field names in the summary', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: defaultPlaceholderFieldName, operator: '=', value: 'test' }],
      };
      const result = formatQuery(query, 'diagnostics');
      expect(result.fieldSummary[defaultPlaceholderFieldName]).toEqual({
        ruleCount: 1,
        invalidCount: 1,
      });
    });
  });

  describe('query-level validator', () => {
    it('uses validationMap entries', () => {
      const validator = (): ValidationMap => ({
        'r-1': { valid: false, reasons: ['Name is required'] },
        'r-2': true,
      });
      const result = formatQuery(validQuery, { format: 'diagnostics', validator });
      expect(result.query.valid).toBe(false);
      expect(result.query.rules[0]).toMatchObject({ valid: false, reasons: ['Name is required'] });
      expect(result.query.rules[1]).toMatchObject({ valid: true });
      expect(result.query.rules[1]).not.toHaveProperty('reasons');
    });

    it('handles validator returning false for group IDs', () => {
      const validator = (): ValidationMap => ({ 'g-sub': false });
      const result = formatQuery(nestedQuery, { format: 'diagnostics', validator });
      expect(result.query.valid).toBe(false);
      const subGroup = result.query.rules[1] as RuleGroupDiagnosticsResult;
      expect(subGroup.valid).toBe(false);
    });

    it('still annotates every rule when validator returns boolean false', () => {
      const validator = () => false;
      const result = formatQuery(validQuery, { format: 'diagnostics', validator });
      expect(result.query.valid).toBe(true);
      expect(result.query.rules).toHaveLength(2);
      expect(result.query.rules[0]).toMatchObject({ valid: true, field: 'firstName' });
    });

    it('handles validationMap with reasons on groups', () => {
      const validator = (): ValidationMap => ({
        'g-root': { valid: false, reasons: ['Group needs at least 2 rules'] },
        'r-1': true,
      });
      const result = formatQuery(validQuery, { format: 'diagnostics', validator });
      expect(result.query.valid).toBe(false);
      expect(result.query.reasons).toEqual(['Group needs at least 2 rules']);
    });

    it('does not include reasons when validationMap entry is a bare false', () => {
      const validator = (): ValidationMap => ({ 'r-1': false });
      const result = formatQuery(validQuery, { format: 'diagnostics', validator });
      expect(result.query.rules[0]).toMatchObject({ valid: false });
      expect(result.query.rules[0]).not.toHaveProperty('reasons');
    });
  });

  describe('field-level validator', () => {
    it('marks rules invalid based on field validator', () => {
      const result = formatQuery(validQuery, {
        format: 'diagnostics',
        fields: [
          { name: 'firstName', label: 'First Name', validator: () => false },
          { name: 'age', label: 'Age' },
        ],
      });
      expect(result.query.valid).toBe(false);
      expect(result.query.rules[0]).toMatchObject({ valid: false });
      expect(result.query.rules[1]).toMatchObject({ valid: true });
    });

    it('passes through reasons from field validator', () => {
      const result = formatQuery(validQuery, {
        format: 'diagnostics',
        fields: [
          {
            name: 'firstName',
            label: 'First Name',
            validator: () => ({ valid: false, reasons: ['Must be longer than 5 chars'] }),
          },
          { name: 'age', label: 'Age' },
        ],
      });
      expect(result.query.rules[0]).toMatchObject({
        valid: false,
        reasons: ['Must be longer than 5 chars'],
      });
    });
  });

  describe('independent combinators', () => {
    it('handles IC queries with valid rules', () => {
      const icQuery: DefaultRuleGroupTypeIC = convertToIC(validQuery);
      const result = formatQuery(icQuery, 'diagnostics');
      expect(result.query.valid).toBe(true);
      expect(result.query.rules).toHaveLength(3);
      expect(result.query.rules[0]).toMatchObject({ valid: true, field: 'firstName' });
      expect(result.query.rules[1]).toBe('and');
      expect(result.query.rules[2]).toMatchObject({ valid: true, field: 'age' });
    });

    it('handles IC queries with invalid rules', () => {
      const icQuery: DefaultRuleGroupTypeIC = {
        rules: [
          { id: 'r-1', field: defaultPlaceholderFieldName, operator: '=', value: 'test' },
          'and',
          { id: 'r-2', field: 'age', operator: '>', value: 26 },
        ],
      };
      const result = formatQuery(icQuery, 'diagnostics');
      expect(result.query.valid).toBe(false);
      expect(result.query.rules[0]).toMatchObject({ valid: false });
      expect(result.query.rules[1]).toBe('and');
      expect(result.query.rules[2]).toMatchObject({ valid: true });
    });

    it('handles nested IC groups', () => {
      const icQuery: DefaultRuleGroupTypeIC = convertToIC(nestedQuery);
      const result = formatQuery(icQuery, 'diagnostics');
      expect(result.query.valid).toBe(true);
      const subGroup = result.query.rules.find(
        r => typeof r !== 'string' && 'rules' in r
      ) as RuleGroupICDiagnosticsResult;
      expect(subGroup).toBeDefined();
      expect(subGroup.valid).toBe(true);
    });

    it('passes through reasons on IC groups', () => {
      const icQuery: DefaultRuleGroupTypeIC = {
        id: 'g-ic',
        rules: [{ id: 'r-1', field: 'firstName', operator: '=', value: 'Steve' }],
      };
      const validator = (): ValidationMap => ({
        'g-ic': { valid: false, reasons: ['IC group invalid'] },
      });
      const result = formatQuery(icQuery, { format: 'diagnostics', validator });
      expect(result.query.valid).toBe(false);
      expect(result.query.reasons).toEqual(['IC group invalid']);
    });
  });

  describe('value/type mismatch', () => {
    it('flags non-numeric values for number fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'age', operator: '>', value: 'abc' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'age', label: 'Age', inputType: 'number' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ id: 'r-1', code: 'VALUE_TYPE_MISMATCH', source: 'type-check' })
      );
    });

    it('does not flag numeric values for number fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'age', operator: '>', value: 26 }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'age', label: 'Age', inputType: 'number' }],
      });
      expect(result.diagnostics.filter(d => d.code === 'VALUE_TYPE_MISMATCH')).toHaveLength(0);
    });

    it('does not flag numeric string values for number fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'age', operator: '>', value: '26' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'age', label: 'Age', inputType: 'number' }],
      });
      expect(result.diagnostics.filter(d => d.code === 'VALUE_TYPE_MISMATCH')).toHaveLength(0);
    });

    it('flags non-numeric values for range fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'score', operator: '=', value: 'abc' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'score', label: 'Score', inputType: 'range' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    it('does not flag empty values for number fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'age', operator: '>', value: '' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'age', label: 'Age', inputType: 'number' }],
      });
      expect(result.diagnostics.filter(d => d.code === 'VALUE_TYPE_MISMATCH')).toHaveLength(0);
    });

    it('does not produce type-check diagnostics when no fields config is provided', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'age', operator: '>', value: 'abc' }],
      };
      const result = formatQuery(query, 'diagnostics');
      expect(result.diagnostics.filter(d => d.source === 'type-check')).toHaveLength(0);
    });

    it('does not produce type-check diagnostics for text fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'firstName', operator: '=', value: 'Steve' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'firstName', label: 'First Name', inputType: 'text' }],
      });
      expect(result.diagnostics.filter(d => d.source === 'type-check')).toHaveLength(0);
    });

    // -- date --
    it('flags non-date values for date fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'dob', operator: '=', value: 'not-a-date' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'dob', label: 'DOB', inputType: 'date' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ id: 'r-1', code: 'VALUE_TYPE_MISMATCH', source: 'type-check' })
      );
    });

    it('flags impossible dates for date fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'dob', operator: '=', value: '2024-02-30' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'dob', label: 'DOB', inputType: 'date' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    it('does not flag valid date values', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'dob', operator: '=', value: '2024-01-15' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'dob', label: 'DOB', inputType: 'date' }],
      });
      expect(result.diagnostics.filter(d => d.code === 'VALUE_TYPE_MISMATCH')).toHaveLength(0);
    });

    it('flags non-string values for date fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'dob', operator: '=', value: 12345 }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'dob', label: 'DOB', inputType: 'date' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    // -- datetime-local --
    it('flags non-datetime values for datetime-local fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'ts', operator: '=', value: 'not-a-datetime' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'ts', label: 'Timestamp', inputType: 'datetime-local' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    it('flags non-string values for datetime-local fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'ts', operator: '=', value: 12345 }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'ts', label: 'Timestamp', inputType: 'datetime-local' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    it('flags malformed date/time parts in datetime-local values', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'ts', operator: '=', value: '2024T10:30' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'ts', label: 'Timestamp', inputType: 'datetime-local' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    it('flags out-of-range time in datetime-local values', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'ts', operator: '=', value: '2024-01-15T25:00' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'ts', label: 'Timestamp', inputType: 'datetime-local' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    it('does not flag valid datetime-local values', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'ts', operator: '=', value: '2024-01-15T10:30' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'ts', label: 'Timestamp', inputType: 'datetime-local' }],
      });
      expect(result.diagnostics.filter(d => d.code === 'VALUE_TYPE_MISMATCH')).toHaveLength(0);
    });

    it('does not flag datetime-local values with seconds', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'ts', operator: '=', value: '2024-01-15T10:30:45' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'ts', label: 'Timestamp', inputType: 'datetime-local' }],
      });
      expect(result.diagnostics.filter(d => d.code === 'VALUE_TYPE_MISMATCH')).toHaveLength(0);
    });

    it('accepts ISO 8601 with timezone for datetime-local fields', () => {
      for (const value of [
        '2024-01-15T10:30:00Z',
        '2024-01-15T10:30:00+05:30',
        '2024-01-15T10:30:00-08:00',
        '2024-01-15T10:30:00+0530',
      ]) {
        const query: DefaultRuleGroupType = {
          id: 'g-root',
          combinator: 'and',
          rules: [{ id: 'r-1', field: 'ts', operator: '=', value }],
        };
        const result = formatQuery(query, {
          format: 'diagnostics',
          fields: [{ name: 'ts', label: 'Timestamp', inputType: 'datetime-local' }],
        });
        expect(result.diagnostics.filter(d => d.code === 'VALUE_TYPE_MISMATCH')).toHaveLength(0);
      }
    });

    it('flags impossible dates in datetime-local values', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'ts', operator: '=', value: '2024-02-30T10:30' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'ts', label: 'Timestamp', inputType: 'datetime-local' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    // -- time --
    it('flags non-time values for time fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'start', operator: '=', value: 'noon' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'start', label: 'Start', inputType: 'time' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    it('flags non-string values for time fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'start', operator: '=', value: 1030 }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'start', label: 'Start', inputType: 'time' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    it('does not flag valid time values', () => {
      for (const value of ['10:30', '23:59', '00:00', '10:30:45', '10:30:45.123']) {
        const query: DefaultRuleGroupType = {
          id: 'g-root',
          combinator: 'and',
          rules: [{ id: 'r-1', field: 'start', operator: '=', value }],
        };
        const result = formatQuery(query, {
          format: 'diagnostics',
          fields: [{ name: 'start', label: 'Start', inputType: 'time' }],
        });
        expect(result.diagnostics.filter(d => d.code === 'VALUE_TYPE_MISMATCH')).toHaveLength(0);
      }
    });

    it('flags out-of-range time values', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'start', operator: '=', value: '25:00' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'start', label: 'Start', inputType: 'time' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    // -- month --
    it('flags non-month values for month fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'period', operator: '=', value: 'January' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'period', label: 'Period', inputType: 'month' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    it('flags non-string values for month fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'period', operator: '=', value: 6 }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'period', label: 'Period', inputType: 'month' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    it('does not flag valid month values', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'period', operator: '=', value: '2024-06' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'period', label: 'Period', inputType: 'month' }],
      });
      expect(result.diagnostics.filter(d => d.code === 'VALUE_TYPE_MISMATCH')).toHaveLength(0);
    });

    it('flags out-of-range month values', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'period', operator: '=', value: '2024-13' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'period', label: 'Period', inputType: 'month' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    // -- week --
    it('flags non-week values for week fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'wk', operator: '=', value: 'week-1' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'wk', label: 'Week', inputType: 'week' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    it('flags non-string values for week fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'wk', operator: '=', value: 3 }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'wk', label: 'Week', inputType: 'week' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    it('does not flag valid week values', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'wk', operator: '=', value: '2024-W03' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'wk', label: 'Week', inputType: 'week' }],
      });
      expect(result.diagnostics.filter(d => d.code === 'VALUE_TYPE_MISMATCH')).toHaveLength(0);
    });

    it('flags out-of-range week values', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'wk', operator: '=', value: '2024-W54' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'wk', label: 'Week', inputType: 'week' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    // -- color --
    it('flags non-color values for color fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'bg', operator: '=', value: 'red' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'bg', label: 'Background', inputType: 'color' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    it('flags non-string values for color fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'bg', operator: '=', value: 0xff0000 }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'bg', label: 'Background', inputType: 'color' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    it('does not flag valid color values (6-digit and 3-digit hex)', () => {
      for (const value of ['#ff0000', '#FFF', '#abc', '#AABBCC']) {
        const query: DefaultRuleGroupType = {
          id: 'g-root',
          combinator: 'and',
          rules: [{ id: 'r-1', field: 'bg', operator: '=', value }],
        };
        const result = formatQuery(query, {
          format: 'diagnostics',
          fields: [{ name: 'bg', label: 'Background', inputType: 'color' }],
        });
        expect(result.diagnostics.filter(d => d.code === 'VALUE_TYPE_MISMATCH')).toHaveLength(0);
      }
    });

    // -- url --
    it('flags non-url values for url fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'website', operator: '=', value: 'not a url' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'website', label: 'Website', inputType: 'url' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    it('flags non-string values for url fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'website', operator: '=', value: true }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'website', label: 'Website', inputType: 'url' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    it('does not flag valid url values', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'website', operator: '=', value: 'https://example.com' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'website', label: 'Website', inputType: 'url' }],
      });
      expect(result.diagnostics.filter(d => d.code === 'VALUE_TYPE_MISMATCH')).toHaveLength(0);
    });

    // -- email --
    it('flags non-email values for email fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'contact', operator: '=', value: 'not-an-email' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'contact', label: 'Contact', inputType: 'email' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    it('flags non-string values for email fields', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'contact', operator: '=', value: 42 }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'contact', label: 'Contact', inputType: 'email' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    it('does not flag valid email values', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'contact', operator: '=', value: 'user@example.com' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'contact', label: 'Contact', inputType: 'email' }],
      });
      expect(result.diagnostics.filter(d => d.code === 'VALUE_TYPE_MISMATCH')).toHaveLength(0);
    });

    it('checks email values with many dots in linear time', () => {
      const value = `a@${'.'.repeat(100_000)}@`;
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'contact', operator: '=', value }],
      };
      const start = performance.now();
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'contact', label: 'Contact', inputType: 'email' }],
      });
      expect(performance.now() - start).toBeLessThan(1000);
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'VALUE_TYPE_MISMATCH' })
      );
    });

    it.each(['a@.b.c', 'a@b..c', 'a.b@c.d.e'])('does not flag %s', value => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'contact', operator: '=', value }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'contact', label: 'Contact', inputType: 'email' }],
      });
      expect(result.diagnostics.filter(d => d.code === 'VALUE_TYPE_MISMATCH')).toHaveLength(0);
    });

    it.each([
      ['between', [18, 65], 0],
      ['between', '18, 65', 0],
      ['in', ['1', 2, '3'], 0],
      ['notBetween', [18, 'abc'], 1],
      ['in', '1, abc', 1],
      ['=', '18, 65', 1],
    ] as [DefaultOperatorName, unknown, number][])(
      'checks each list element (%s %j)',
      (operator, value, mismatches) => {
        const query: DefaultRuleGroupType = {
          id: 'g-root',
          combinator: 'and',
          rules: [{ id: 'r-1', field: 'age', operator, value }],
        };
        const result = formatQuery(query, {
          format: 'diagnostics',
          fields: [{ name: 'age', label: 'Age', inputType: 'number' }],
        });
        expect(result.diagnostics.filter(d => d.code === 'VALUE_TYPE_MISMATCH')).toHaveLength(
          mismatches
        );
      }
    );
  });

  describe('undefined fields', () => {
    it('flags fields in the query that are not in the fields config', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'unknownField', operator: '=', value: 'test' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'firstName', label: 'First Name' }],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ id: 'r-1', code: 'UNDEFINED_FIELD', source: 'field-check' })
      );
      expect(result.query.valid).toBe(false);
      expect(result.query.rules[0]).toMatchObject({ valid: false });
      expect(result.stats).toMatchObject({ validRules: 0, invalidRules: 1, invalidGroups: 1 });
      expect(result.fieldSummary.unknownField).toEqual({ ruleCount: 1, invalidCount: 1 });
    });

    it('does not flag type mismatch for valueSource "field"', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [
          { id: 'r-1', field: 'age', operator: '=', value: 'otherAge', valueSource: 'field' },
        ],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [
          { name: 'age', label: 'Age', inputType: 'number' },
          { name: 'otherAge', label: 'Other Age', inputType: 'number' },
        ],
      });
      expect(result.diagnostics.filter(d => d.code === 'VALUE_TYPE_MISMATCH')).toHaveLength(0);
      expect(result.stats).toMatchObject({ validRules: 1, invalidRules: 0 });
    });

    it.each([
      ['string', 'otherAge, missingA'],
      ['array', ['otherAge', 'missingA']],
    ])('flags undefined fields referenced by valueSource "field" (%s value)', (_, value) => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'age', operator: 'between', value, valueSource: 'field' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [
          { name: 'age', label: 'Age', inputType: 'number' },
          { name: 'otherAge', label: 'Other Age', inputType: 'number' },
        ],
      });
      expect(result.diagnostics.filter(d => d.code === 'UNDEFINED_FIELD')).toEqual([
        expect.objectContaining({
          id: 'r-1',
          message: 'Value field "missingA" is not defined in the fields config',
          source: 'field-check',
        }),
      ]);
      expect(result.query.rules[0]).toMatchObject({ valid: false });
      expect(result.stats).toMatchObject({ validRules: 0, invalidRules: 1 });
    });

    it('does not flag fields that are in the config', () => {
      const result = formatQuery(validQuery, {
        format: 'diagnostics',
        fields: [
          { name: 'firstName', label: 'First Name' },
          { name: 'age', label: 'Age' },
        ],
      });
      expect(result.diagnostics.filter(d => d.code === 'UNDEFINED_FIELD')).toHaveLength(0);
    });

    it('flags fields defined in config but not used in the query', () => {
      const result = formatQuery(validQuery, {
        format: 'diagnostics',
        fields: [
          { name: 'firstName', label: 'First Name' },
          { name: 'age', label: 'Age' },
          { name: 'unusedField', label: 'Unused' },
        ],
      });
      expect(result.diagnostics).toContainEqual(
        expect.objectContaining({ code: 'UNREFERENCED_FIELD', source: 'field-check' })
      );
      const unreferenced = result.diagnostics.find(d => d.code === 'UNREFERENCED_FIELD');
      expect(unreferenced!.message).toContain('unusedField');
    });

    it('does not produce field-check diagnostics when no fields config is provided', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: 'anything', operator: '=', value: 'test' }],
      };
      const result = formatQuery(query, 'diagnostics');
      expect(result.diagnostics.filter(d => d.source === 'field-check')).toHaveLength(0);
    });

    it('does not flag placeholder fields as undefined', () => {
      const query: DefaultRuleGroupType = {
        id: 'g-root',
        combinator: 'and',
        rules: [{ id: 'r-1', field: defaultPlaceholderFieldName, operator: '=', value: 'test' }],
      };
      const result = formatQuery(query, {
        format: 'diagnostics',
        fields: [{ name: 'firstName', label: 'First Name' }],
      });
      expect(result.diagnostics.filter(d => d.code === 'UNDEFINED_FIELD')).toHaveLength(0);
    });
  });

  describe('structure checks', () => {
    const structure = (q: unknown) =>
      formatQuery(q as DefaultRuleGroupType, 'diagnostics').diagnostics.filter(
        d => d.source === 'structure-check'
      );
    const r = { field: 'f', operator: '=', value: 'v' };

    it('accepts valid IC alternation', () => {
      expect(structure({ rules: [] })).toEqual([]);
      expect(structure({ rules: [r, 'and', { rules: [r, 'or', r] }] })).toEqual([]);
    });

    it('flags missing combinator in IC group', () => {
      expect(structure({ id: 'g', rules: [r, r] })).toEqual([
        {
          id: 'g',
          path: [],
          code: 'INVALID_STRUCTURE',
          message: 'Expected a combinator string at index 1',
          source: 'structure-check',
        },
      ]);
    });

    it('flags combinator in rule position in IC group', () => {
      const [d] = structure({ rules: ['and', r] });
      expect(d.message).toBe('Expected a rule or group at index 0, found combinator "and"');
      expect(d.id).toBe('');
    });

    it('flags trailing combinator in IC group', () => {
      expect(structure({ rules: [r, 'and'] }).map(d => d.message)).toEqual([
        'Group ends with a combinator string',
      ]);
    });

    it('flags nested IC group w/ path', () => {
      expect(structure({ rules: [r, 'and', { rules: [r, r] }] })[0].path).toEqual([2]);
    });

    it('flags combinator strings in standard group', () => {
      expect(structure({ combinator: 'and', rules: [r, 'or', r] }).map(d => d.message)).toEqual([
        'Group has a combinator string at index 1; only rules and groups are allowed',
      ]);
    });

    it('does not affect validity', () => {
      const result = formatQuery({ rules: [r, r] } as unknown as DefaultRuleGroupTypeIC, {
        format: 'diagnostics',
      });
      expect(result.query.valid).toBe(true);
    });
  });

  describe('field config checks', () => {
    const fields = [
      { name: 'status', label: 'Status', operators: [{ name: '=', label: '=' }] },
      {
        name: 'grouped',
        label: 'Grouped',
        operators: [{ label: 'G', options: [{ name: 'in', label: 'in' }] }],
      },
      { name: 'age', label: 'Age' },
      {
        name: 'color',
        label: 'Color',
        valueEditorType: 'select' as const,
        values: [
          { label: 'Warm', options: [{ name: 'red', label: 'Red' }] },
          { label: 'Cool', options: [{ name: 'blue', label: 'Blue' }] },
        ],
      },
      {
        name: 'tags',
        label: 'Tags',
        valueEditorType: 'multiselect' as const,
        values: [
          { name: 'a', label: 'A' },
          { name: 'b', label: 'B' },
        ],
      },
      {
        name: 'freeText',
        label: 'Free',
        valueEditorType: 'text' as const,
        values: [{ name: 'x', label: 'X' }],
      },
      { name: 'emptyValues', label: 'Empty', values: [] },
      { name: 'active', label: 'Active', valueEditorType: 'checkbox' as const },
      {
        name: 'flag',
        label: 'Flag',
        valueEditorType: 'checkbox' as const,
        operators: [
          { name: 'isOn', label: 'on', arity: 'unary' as const },
          { name: 'isOff', label: 'off', arity: 1 },
          { name: 'eq', label: 'eq', arity: 2 },
        ],
      },
      {
        name: 'dyn',
        label: 'Dyn',
        valueEditorType: (op: string) => (op === '=' ? ('switch' as const) : ('text' as const)),
      },
    ];
    // oxlint-disable-next-line typescript/no-explicit-any
    const codes = (rules: any[], extra: object = {}) =>
      formatQuery(
        { combinator: 'and', rules } as DefaultRuleGroupType,
        { format: 'diagnostics', fields, ...extra } as { format: 'diagnostics' }
      )
        .diagnostics.filter(d => d.code !== 'UNREFERENCED_FIELD')
        .map(d => [d.code, d.message]);

    it('flags operator not in field.operators (incl. optgroups)', () => {
      expect(codes([{ field: 'status', operator: '!=', value: 'x' }])).toEqual([
        ['INVALID_OPERATOR', 'Operator "!=" is not valid for field "status"'],
      ]);
      expect(codes([{ field: 'status', operator: '=', value: 'x' }])).toEqual([]);
      expect(codes([{ field: 'grouped', operator: 'in', value: 'x' }])).toEqual([]);
    });

    it('skips operator check when field has no operators or operator is placeholder', () => {
      expect(codes([{ field: 'age', operator: 'whatever', value: '1' }])).toEqual([]);
      expect(
        codes([{ field: 'status', operator: defaultPlaceholderOperatorName, value: 'x' }])
      ).toEqual([['PLACEHOLDER_OPERATOR', 'Rule has a placeholder operator']]);
    });

    it('flags between arity', () => {
      expect(codes([{ field: 'age', operator: 'between', value: [1] }])).toEqual([
        ['INVALID_VALUE_ARITY', 'Operator "between" requires exactly 2 values; found 1'],
      ]);
      expect(codes([{ field: 'age', operator: 'notBetween', value: '1,2,3' }])).toEqual([
        ['INVALID_VALUE_ARITY', 'Operator "notBetween" requires exactly 2 values; found 3'],
      ]);
      expect(codes([{ field: 'age', operator: 'between', value: '1,2' }])).toEqual([]);
    });

    it('flags empty in list', () => {
      expect(codes([{ field: 'age', operator: 'notIn', value: [] }])).toEqual([
        ['INVALID_VALUE_ARITY', 'Operator "notIn" requires at least 1 value'],
      ]);
      expect(codes([{ field: 'age', operator: 'in', value: 'x' }])).toEqual([]);
    });

    it('skips value checks for unary operators and placeholder values', () => {
      expect(codes([{ field: 'color', operator: 'null', value: 'zzz' }])).toEqual([]);
      expect(codes([{ field: 'color', operator: 'notNull', value: 'zzz' }])).toEqual([]);
      expect(codes([{ field: 'flag', operator: 'isOn', value: 'zzz' }])).toEqual([]);
      expect(codes([{ field: 'flag', operator: 'isOff', value: 'zzz' }])).toEqual([]);
      expect(codes([{ field: 'flag', operator: 'eq', value: 'zzz' }])).toHaveLength(1);
      expect(
        codes([{ field: 'color', operator: 'between', value: '~' }], { placeholderValueName: '~' })
      ).toEqual([['PLACEHOLDER_VALUE', 'Rule has a placeholder value']]);
    });

    it('flags values not in options (incl. optgroups)', () => {
      expect(codes([{ field: 'color', operator: '=', value: 'green' }])).toEqual([
        ['VALUE_NOT_IN_OPTIONS', 'Value(s) "green" not in the "values" list for field "color"'],
      ]);
      expect(codes([{ field: 'color', operator: '=', value: 'blue' }])).toEqual([]);
      expect(codes([{ field: 'color', operator: '=', value: '' }])).toEqual([]);
      expect(codes([{ field: 'color', operator: 'in', value: ['red', 'x', null] }])).toEqual([
        ['VALUE_NOT_IN_OPTIONS', 'Value(s) "x" not in the "values" list for field "color"'],
      ]);
    });

    it('splits multiselect string values', () => {
      expect(codes([{ field: 'tags', operator: '=', value: 'a,b' }])).toEqual([]);
      expect(codes([{ field: 'tags', operator: '=', value: 'a,c' }])).toEqual([
        ['VALUE_NOT_IN_OPTIONS', 'Value(s) "c" not in the "values" list for field "tags"'],
      ]);
      expect(codes([{ field: 'tags', operator: '=', value: ['a', 'z'] }])).toHaveLength(1);
    });

    it('skips options check for text editors, empty values, and field value source', () => {
      expect(codes([{ field: 'freeText', operator: '=', value: 'nope' }])).toEqual([]);
      expect(codes([{ field: 'emptyValues', operator: '=', value: 'nope' }])).toEqual([]);
      expect(
        codes([{ field: 'color', operator: '=', value: 'status', valueSource: 'field' }])
      ).toEqual([]);
    });

    it('flags non-boolean values for checkbox/switch editors', () => {
      expect(codes([{ field: 'active', operator: '=', value: 'yes' }])).toEqual([
        ['VALUE_TYPE_MISMATCH', 'Value "yes" is not a boolean (valueEditorType "checkbox")'],
      ]);
      expect(codes([{ field: 'active', operator: '=', value: true }])).toEqual([]);
      expect(codes([{ field: 'active', operator: '=', value: ' FALSE ' }])).toEqual([]);
      expect(codes([{ field: 'dyn', operator: '=', value: 1 }])).toEqual([
        ['VALUE_TYPE_MISMATCH', 'Value "1" is not a boolean (valueEditorType "switch")'],
      ]);
      expect(codes([{ field: 'dyn', operator: '!=', value: 1 }])).toEqual([]);
    });

    it('skips muted rules and unknown fields', () => {
      expect(codes([{ field: 'status', operator: '!=', value: 'x', muted: true }])).toEqual([
        ['MUTED', 'Rule is muted'],
      ]);
      expect(codes([{ field: 'nope', operator: 'between', value: [] }]).map(c => c[0])).toEqual([
        'UNDEFINED_FIELD',
      ]);
    });

    it('does not affect validity', () => {
      const result = formatQuery(
        { combinator: 'and', rules: [{ field: 'status', operator: '!=', value: 'x' }] },
        { format: 'diagnostics', fields }
      );
      expect(result.query.valid).toBe(true);
      expect(result.stats.invalidRules).toBe(0);
    });
  });
});
