export function passwordPolicyError(password: string): string | null {
    const hasLetter = /[A-Za-zÁÉÍÓÚÜáéíóúüÑñ]/.test(password);
    const hasDigit = /\d/.test(password);

    if (password.length < 8 || !hasLetter || !hasDigit) {
        return "Debe tener al menos 8 caracteres, una letra y un número";
    }

    return null;
}
