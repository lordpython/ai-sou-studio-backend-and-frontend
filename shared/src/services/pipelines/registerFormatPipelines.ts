/**
 * Canonical registration of every FormatPipeline on the singleton `formatRouter`.
 * Safe to call multiple times — pipeline classes are stateless; registration only
 * wires format IDs before `dispatch()` or for early `hasPipeline` checks after mount.
 */

import { formatRouter } from './formatRouter';
import { YouTubeNarratorPipeline } from './youtubeNarrator';
import { AdvertisementPipeline } from './advertisement';
import { EducationalPipeline } from './educational';
import { ShortsPipeline } from './shorts';
import { DocumentaryPipeline } from './documentary';
import { MusicVideoPipeline } from './musicVideo';
import { NewsPoliticsPipeline } from './newsPolitics';
import { MovieAnimationPipeline } from './movieAnimation';

export function registerAllFormatPipelines(): void {
  formatRouter.registerPipeline('youtube-narrator', new YouTubeNarratorPipeline());
  formatRouter.registerPipeline('advertisement', new AdvertisementPipeline());
  formatRouter.registerPipeline('educational', new EducationalPipeline());
  formatRouter.registerPipeline('shorts', new ShortsPipeline());
  formatRouter.registerPipeline('documentary', new DocumentaryPipeline());
  formatRouter.registerPipeline('music-video', new MusicVideoPipeline());
  formatRouter.registerPipeline('news-politics', new NewsPoliticsPipeline());
  formatRouter.registerPipeline('movie-animation', new MovieAnimationPipeline());
}
