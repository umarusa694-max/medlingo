import { aiProvider } from '../providers/aiProvider.js';
import { ChatMessage, ChatResponse } from '../providers/types.js';
import {
  SupportedChatLanguageCode,
  getLocalizedEmergencyResponse,
  isEmergencySymptomMessage,
  normalizeSupportedChatLanguage,
  resolveEffectiveChatLanguage,
} from './chatLanguage.js';

export class ChatService {
  /**
   * Process incoming healthcare chat message with localized safety guardrails
   */
  public async handleChat(
    history: ChatMessage[],
    message: string,
    languageCode: SupportedChatLanguageCode = 'en'
  ): Promise<ChatResponse> {
    const trimmed = message.trim();
    if (!trimmed) {
      throw new Error('Message cannot be empty.');
    }

    const validSelected = normalizeSupportedChatLanguage(languageCode) || 'en';
    const effectiveLang = resolveEffectiveChatLanguage(validSelected, trimmed);

    // Emergency quick check on backend in all supported languages
    if (isEmergencySymptomMessage(trimmed)) {
      return getLocalizedEmergencyResponse(effectiveLang);
    }

    return await aiProvider.chat(history, trimmed, effectiveLang);
  }
}

export const chatService = new ChatService();
