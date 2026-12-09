export type Role = 'ADMIN' | 'DEVELOPER';
export interface User { id: string; fullName: string; username: string; email: string; role: Role; status: 'ACTIVE' | 'INACTIVE'; mustChangePassword: boolean; developerProfile?: { id: string; companyName?: string; phone?: string; linkedinProfileUrl?: string } }
export interface ApiErrorBody { error: { code: string; message: string; details?: Record<string, string[]> } }
