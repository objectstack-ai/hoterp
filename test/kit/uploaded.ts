import type { VerifyStack } from '@objectstack/verify';

/** Uploads a file as this person does in a form, and answers its id. What it contains is its name. */
export const uploaded = async <Who extends string>({ stack, tokens }: { stack: Pick<VerifyStack, 'apiAs' | 'raw'>; tokens: Record<Who, string> }, by: Who, filename: string) => {
  const ask = async (path: string, body: unknown) => {
    const answer = await stack.apiAs(tokens[by], 'POST', `/storage/upload/${path}`, body);
    if (!answer.ok) throw new Error(`${path}: ${answer.status} ${await answer.text()}`);
    return ((await answer.json()) as { data: Record<string, any> }).data;
  };
  const { fileId, uploadUrl, method, headers } = await ask('presigned', { filename, mimeType: 'application/pdf', size: filename.length });
  const { pathname, search } = new URL(uploadUrl, 'http://localhost');
  const put = await stack.raw(pathname + search, { method, headers: { authorization: `Bearer ${tokens[by]}`, ...headers }, body: filename });
  if (!put.ok) throw new Error(`upload: ${put.status} ${await put.text()}`);
  await ask('complete', { fileId });
  return fileId as string;
};
