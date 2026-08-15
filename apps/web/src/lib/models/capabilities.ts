export function showsTemperature(model?: {
  supportsTemperature?: boolean;
}): boolean {
  return model?.supportsTemperature !== false;
}

export function showsMaxTokens(model?: {
  supportsMaxTokens?: boolean;
}): boolean {
  return model?.supportsMaxTokens !== false;
}

export function samplingForSave(
  model: { supportsTemperature?: boolean; supportsMaxTokens?: boolean } | undefined,
  values: { temperature?: number | null; maxTokens?: number },
) {
  return {
    temperature:
      model?.supportsTemperature === false ? null : values.temperature,
    maxTokens: model?.supportsMaxTokens === false ? undefined : values.maxTokens,
  };
}
