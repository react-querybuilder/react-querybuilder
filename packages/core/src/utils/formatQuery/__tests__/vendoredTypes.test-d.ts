// Type-only assertions guarding the local structural stand-ins for optional peer dependencies
// against upstream drift. This file has no runtime code; it exists to be typechecked.
import { defineContract, postgres18, postgresDriver } from '@prisma/orm-postgres/contract-builder';
import type { PostgresClient } from '@prisma/orm-postgres/runtime';
import type { Operators, SQL } from 'drizzle-orm';
import type { WhereOptions } from 'sequelize';
import type { RuleGroupType } from '../../../types';
import type {
  DrizzleOperatorsLike,
  DrizzleWhereCallback,
} from '../defaultRuleGroupProcessorDrizzle';
import { formatQuery } from '../formatQuery';

// Drizzle's real `Operators` satisfies the local stand-in...
export type _DrizzleOpsAssignable = Operators extends DrizzleOperatorsLike ? true : never;
const _drizzleOps: DrizzleOperatorsLike = {} as Operators;

// ...and the callback's inferred return type is still Drizzle's own `SQL`.
declare const drizzleWhere: DrizzleWhereCallback;
const _drizzleReturn: SQL | undefined = drizzleWhere({}, {} as Operators);

// Only the RQB → Sequelize direction must hold: the stand-in is deliberately loose.
const _sequelizeWhere: WhereOptions = {};

// Prisma ORM 8+ accepts the callback w/o a cast, and result types are preserved.
const _prismaContract = defineContract(
  { requiredCapabilities: [...postgres18, ...postgresDriver] },
  ({ field, model, type }) => ({
    models: {
      User: model('User', {
        fields: { name: field.column(type.String()), age: field.column(type.Int()).optional() },
      }),
    },
  })
);
declare const prismaDb: PostgresClient<typeof _prismaContract>;
const _prismaRows: PromiseLike<{ name: string; age: number | null }[]> =
  prismaDb.orm.public.User.where(formatQuery({} as RuleGroupType, 'prisma_orm')).all();

export type _Unused = [
  typeof _drizzleOps,
  typeof _drizzleReturn,
  typeof _sequelizeWhere,
  typeof _prismaRows,
];
