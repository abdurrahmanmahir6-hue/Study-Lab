export interface TopicCreateInput {
  title: string;
  phaseId?: string;
  newPhaseTitle?: string;
  newPhaseDescription?: string;
  concept?: string;
  mathematics?: string;
  applications?: string;
  pythonNotes?: string;
  visualizationNotes?: string;
  limitations?: string;
}
export interface CreatedTopic { id: string; title: string; phaseId: string; phaseTitle: string }
