export const DESENVOLVIMENTO_CPF = '10829678310';

export function podeAcessarDesenvolvimento(authUser) {
  const cpf = String(authUser?.cpf || '').replace(/\D/g, '');
  return cpf === DESENVOLVIMENTO_CPF;
}
