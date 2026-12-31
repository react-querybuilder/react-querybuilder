export type CELExpressionType =
  | 'Addition'
  | 'BooleanLiteral'
  | 'BytesLiteral'
  | 'ConditionalAnd'
  | 'ConditionalExpr'
  | 'ConditionalOr'
  | 'Division'
  | 'DynamicPropertyAccessor'
  | 'ExpressionGroup'
  | 'ExpressionList'
  | 'FieldInit'
  | 'FieldInits'
  | 'MessageInit'
  | 'FloatLiteral'
  | 'FunctionCall'
  | 'Identifier'
  | 'IntegerLiteral'
  | 'List'
  | 'Map'
  | 'MapInit'
  | 'MapInits'
  | 'Member'
  | 'Modulo'
  | 'Multiplication'
  | 'Negation'
  | 'Negative'
  | 'NullLiteral'
  | 'Property'
  | 'Relation'
  | 'StringLiteral'
  | 'Subtraction'
  | 'Unary'
  | 'UnsignedIntegerLiteral'
  // RQB-specific:
  | 'LikeExpression'
  | 'SubqueryExpression';

export type CELRelop = '==' | '>=' | '>' | '<=' | '<' | '!=' | 'in';

export interface CELExpression {
  type: CELExpressionType;
}
export interface CELIdentifier<LimitTo extends string = string> extends CELExpression {
  type: 'Identifier';
  value: LimitTo;
}
export interface CELStringLiteral extends CELExpression {
  type: 'StringLiteral';
  value: `'${string}'` | `"${string}"` | `'''${string}'''` | `"""${string}"""`;
}
export interface CELBytesLiteral extends CELExpression {
  type: 'BytesLiteral';
  value: string;
}
export interface CELIntegerLiteral extends CELExpression {
  type: 'IntegerLiteral';
  value: number | bigint;
}
export interface CELUnsignedIntegerLiteral extends CELExpression {
  type: 'UnsignedIntegerLiteral';
  value: number | bigint;
}
export interface CELFloatLiteral extends CELExpression {
  type: 'FloatLiteral';
  value: number;
}
export interface CELBooleanLiteral extends CELExpression {
  type: 'BooleanLiteral';
  value: boolean;
}
export interface CELNullLiteral extends CELExpression {
  type: 'NullLiteral';
  value: null;
}
export interface CELRelation extends CELExpression {
  type: 'Relation';
  left: CELExpression;
  operator: CELRelop;
  right: CELExpression;
}
export interface CELConditionalExpr extends CELExpression {
  type: 'ConditionalExpr';
  condition: CELExpression;
  valueIfTrue: CELExpression;
  valueIfFalse: CELExpression;
}
export interface CELNegation extends CELExpression {
  type: 'Negation';
  negations: number;
  value: CELPrimary;
}
export interface CELNegative extends CELExpression {
  type: 'Negative';
  negatives: number;
  value: CELMember;
}
export interface CELMember extends CELExpression {
  type: 'Member';
  value?: CELPrimary;
  left?: CELPrimary | CELMember | CELNegation;
  right?: CELIdentifier;
  list?: CELExpressionList;
}
export interface CELMemberIdentifierChain extends CELMember {
  type: 'Member';
  value: never;
  left: CELMemberIdentifierChain;
  right: CELIdentifier;
  list: never;
}
export interface CELMemberNegatedIdentifier extends CELNegation {
  value: CELIdentifier;
}
export interface CELMemberNegatedIdentifierChain extends CELExpression {
  value: never;
  left: CELMemberIdentifierChain | CELMemberNegatedIdentifier;
  right: CELIdentifier;
  list: never;
}
export interface CELDynamicPropertyAccessor extends CELExpression {
  type: 'DynamicPropertyAccessor';
  left: CELMember;
  right: CELExpression;
}
export interface CELProperty extends CELExpression {
  type: 'Property';
  value: CELIdentifier;
  args?: CELExpressionList;
  trailingComma?: boolean;
}
export interface CELFunctionCall extends CELExpression {
  type: 'FunctionCall';
  name: CELIdentifier;
  args: CELExpressionList;
  trailingComma?: boolean;
}
export interface CELExpressionGroup extends CELExpression {
  type: 'ExpressionGroup';
  value: CELExpression;
}
export interface CELList extends CELExpression {
  type: 'List';
  value: CELExpressionList;
  trailingComma?: boolean;
}
export interface CELMap extends CELExpression {
  type: 'Map';
  value: CELMapInits;
  trailingComma?: boolean;
}
export interface CELAddition extends CELExpression {
  type: 'Addition';
  left: CELExpression;
  right: CELExpression;
}
export interface CELSubtraction extends CELExpression {
  type: 'Subtraction';
  left: CELExpression;
  right: CELExpression;
}
export interface CELMultiplication extends CELExpression {
  type: 'Multiplication';
  left: CELExpression;
  right: CELExpression;
}
export interface CELDivision extends CELExpression {
  type: 'Division';
  left: CELExpression;
  right: CELExpression;
}
export interface CELModulo extends CELExpression {
  type: 'Modulo';
  left: CELExpression;
  right: CELExpression;
}
export interface CELConditionalOr extends CELExpression {
  type: 'ConditionalOr';
  left: CELExpression;
  right: CELExpression;
}
export interface CELConditionalAnd extends CELExpression {
  type: 'ConditionalAnd';
  left: CELExpression;
  right: CELExpression;
}
export interface CELExpressionList extends CELExpression {
  type: 'ExpressionList';
  value: CELExpression[];
}
export interface CELMessageInit extends CELExpression {
  type: 'MessageInit';
  left: CELMember;
  list: CELFieldInits;
  trailingComma?: boolean;
}
export interface CELFieldInits extends CELExpression {
  type: 'FieldInits';
  value: CELFieldInit[];
}
export interface CELFieldInit extends CELExpression {
  type: 'FieldInit';
  left: CELIdentifier;
  right: CELExpression;
}
export interface CELMapInits extends CELExpression {
  type: 'MapInits';
  value: CELMapInit[];
}
export interface CELMapInit extends CELExpression {
  type: 'MapInit';
  left: CELExpression;
  right: CELExpression;
}

// RQB-specific:
export interface CELLikeExpression extends CELExpression {
  type: 'LikeExpression';
  left: CELIdentifier | CELMemberIdentifierChain;
  right: CELIdentifier<'contains' | 'startsWith' | 'endsWith' | 'matches'>;
  list: CELExpressionList & { value: [CELStringLiteral | CELIdentifier] };
}
export interface CELNegatedLikeExpression extends CELExpression {
  type: 'LikeExpression';
  left: CELMemberNegatedIdentifier | CELMemberNegatedIdentifierChain;
  right: CELIdentifier<'contains' | 'startsWith' | 'endsWith' | 'matches'>;
  list: CELExpressionList & { value: [CELStringLiteral | CELIdentifier] };
}
export interface CELSubqueryExpression extends CELExpression {
  type: 'Member';
  left: CELIdentifier | CELMemberIdentifierChain;
  right: CELIdentifier<'all' | 'exists'>;
  list: CELExpressionList & { value: [CELIdentifier, CELExpression] };
}
export interface CELNegatedSubqueryExpression extends CELExpression {
  type: 'Member';
  left: CELMemberNegatedIdentifier | CELMemberNegatedIdentifierChain;
  right: CELIdentifier<'all' | 'exists'>;
  list: CELExpressionList & { value: [CELIdentifier, CELExpression] };
}

export type CELNumericLiteral = CELIntegerLiteral | CELUnsignedIntegerLiteral | CELFloatLiteral;
export type CELLiteral =
  | CELStringLiteral
  | CELBytesLiteral
  | CELNumericLiteral
  | CELBooleanLiteral
  | CELNullLiteral;
export type CELPrimary =
  | CELProperty
  | CELIdentifier
  | CELExpressionGroup
  | CELFunctionCall
  | CELLiteral
  | CELList
  | CELMap;
export type CELMathOperation =
  | CELAddition
  | CELSubtraction
  | CELMultiplication
  | CELDivision
  | CELModulo;

export interface ParsedCEL {
  nodeType: 'Main';
  value: CELExpression;
}

/**
 * A CEL operand subtree that {@link parseCEL!ParseCELOptions.getExpression} may receive — an
 * arithmetic infix node (`Addition`/`Subtraction`/`Multiplication`/`Division`/`Modulo`,
 * optionally wrapped in an `ExpressionGroup`), a `FunctionCall`, or a `ConditionalExpr` (the
 * `min`/`max` emulated template).
 */
export type CELExpressionOperand = CELExpression;

/** Context passed to {@link parseCEL!ParseCELOptions.getExpression}. */
export interface ParseCELExpressionContext {
  /** Returns `true` if the field is configured (or if no `fields` were supplied). */
  fieldExists: (fieldName: string) => boolean;
}
