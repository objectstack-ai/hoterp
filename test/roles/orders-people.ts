import type { Role } from '../fixtures/stock-company';
import { openGoods } from '../orders/goods/acts';

/** Whoever a test of the role table of docs/stages/02/design.md may name: the holders of one set each, and two who administer. */
export type Person = Role | 'administrator' | 'installer';
export const EVERYBODY: Person[] = ['employee', 'clerk', 'manager', 'masterData', 'seesCosts', 'sales', 'purchasing', 'accounts', 'accountsManager', 'administrator', 'installer'];

/** Lets two more people in: `administrator` holds the position of that name, `installer` administers the installation and holds nothing of ours. */
export const withAdministrators = async <Room extends Pick<Awaited<ReturnType<typeof openGoods>>, 'stack' | 'tokens' | 'call'>>(room: Room) => {
  const { stack } = room;
  const tokens = room.tokens as Record<Person, string>;
  tokens.installer = await stack.signIn();
  tokens.administrator = await stack.signUp('administrator@example.com');
  const [{ id }] = await stack.rows('sys_user', { email: 'administrator@example.com' });
  await stack.seed('sys_user_position', [{ user_id: id, position: 'erp_administrator' }]);
  return {
    ...room,
    as: (person: Person) => person as Role,
    ask: (person: Person, method: string, path: string, body?: unknown) => room.call(person as Role, method, `/data/${path}`, body),
    /** What the server wrote back, word for word: a price is looked for in all of it. */
    async words(person: Person, method: string, path: string, body?: unknown) {
      const answer = await stack.apiAs(tokens[person], method, path, body);
      return { status: answer.status, text: await answer.text() };
    },
  };
};
/** The room of receipts and deliveries with everybody. */
export const openWithEverybody = async () => withAdministrators(await openGoods());
export type Company = Awaited<ReturnType<typeof openWithEverybody>>;
