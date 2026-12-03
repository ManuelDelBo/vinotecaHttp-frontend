import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { OffersService } from '../../services/offers.service';

/**
 * Banner de la campaña destacada del Home: la más reciente entre las vigentes y visibles (`OffersService.featuredCampaign`).
 * Mismo lenguaje visual que los banners de `/offers`, en una versión más baja. No muestra nada (ni espacio reservado) si no hay
 * campaña, mientras carga o si la carga falló: el Home sigue funcionando igual. Solo lee la carga compartida del servicio.
 */
@Component({
    selector: 'app-featured-campaign',
    imports: [RouterLink],
    templateUrl: './featured-campaign.html',
    styleUrl: './featured-campaign.css'
})
export class FeaturedCampaign {

    readonly campaign = inject(OffersService).featuredCampaign;

    private readonly brokenCover = signal<string | null>(null);

    readonly hasCover = computed(() => {
        const campaign = this.campaign();

        return !!campaign?.coverImageUrl && this.brokenCover() !== campaign.id;
    });

    readonly initial = computed(() => this.campaign()?.name.trim().charAt(0).toUpperCase() || 'V');

    coverFailed(): void {
        this.brokenCover.set(this.campaign()?.id ?? null);
    }
}
