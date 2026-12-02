import type { Metadata } from "next";
import { ClearLocalDataButton } from "@/components/legal/clear-local-data-button";
import { LegalPageShell } from "@/components/legal/legal-page-shell";
import { TodoValue } from "@/components/legal/todo-value";
import { legalConfig } from "@/lib/legal/legal-config";

export const metadata: Metadata = {
  title: "Politique de confidentialité",
  description: "Ce qu’AntaVerse stocke, où, pourquoi, et vos droits.",
};
export default function PrivacyPolicyPage() {
  return (
    <LegalPageShell title="Politique de confidentialité">
      <p className="legal-meta">
        Version {legalConfig.policyVersion} —{" "}
        <TodoValue
          value={legalConfig.policyEffectiveDate}
          label="date à renseigner avant publication"
        />
        .
      </p>
      <div className="legal-callout">
        <p>
          Les jeux d’ambiance fonctionnent localement. Dans Sport uniquement, un compte facultatif
          permet de sauvegarder le carnet en ligne, de retrouver des amis et de recevoir des
          notifications. AntaVerse n’intègre pas de publicité ni d’analyse d’audience.
        </p>
      </div>
      <h2>1. Responsable et contact</h2>
      <p>
        AntaVerse est éditée par{" "}
        <TodoValue
          value={legalConfig.legalPublisherName}
          label="identité de l’éditeur à renseigner avant publication"
        />
        . Pour vos données :{" "}
        <TodoValue
          value={legalConfig.privacyEmail}
          label="adresse de contact vie privée à renseigner avant publication"
        />
        .
      </p>
      <h2>2. Données utilisées</h2>
      <p>
        Les jeux conservent les prénoms, équipes, réponses, scores et parties nécessaires à leur
        fonctionnement. Ces données ne sont pas envoyées à la sauvegarde Sport.
      </p>
      <p>
        Sport conserve les séances datées, exercices, séries, matériel, charges, répétitions et
        favoris. Sans compte, ce carnet reste sur votre appareil. Avec un compte, il est aussi
        sauvegardé chez Supabase.
      </p>
      <p>
        Le compte Sport utilise un e-mail et un mot de passe, ou Google ou Apple, et un pseudo
        choisi par vous. Supabase gère l’authentification ; le mot de passe n’est jamais inclus dans
        les sauvegardes. Le pseudo et l’identifiant public sont visibles dans la liste des joueurs
        Sport connectés, sans e-mail.
      </p>
      <p>
        Les demandes d’amis et amitiés sont enregistrées en ligne. Seuls les amis acceptés peuvent
        consulter vos séances terminées : titre, date, exercices, charges et répétitions. La séance
        active et les favoris restent privés. Retirer un ami révoque son accès serveur.
      </p>
      <p>
        Un ami accepté peut aimer une séance ou y laisser un commentaire. Ces réactions et
        commentaires, ainsi que le pseudo de leur auteur, sont enregistrés en ligne et visibles par
        vous et vos amis communs. L’auteur peut supprimer son commentaire ; le propriétaire de la
        séance peut retirer tout commentaire laissé sur ses séances. Supprimer une séance ou un
        compte efface les réactions et commentaires associés.
      </p>
      <p>
        L’assistant Sport est facultatif et réservé aux comptes connectés. Le toucher sur un bouton
        de préparation, de relecture ou de progression envoie la demande et le contexte du carnet à
        notre fonction Supabase, puis à l’API d’Anthropic. Pour importer un programme, vous saisissez
        le texte puis le transmettez avec un seul envoi. Le modèle demandé est Claude Sonnet 5.5,
        avec une réflexion adaptative et un niveau d’effort élevé ; lorsque son filtre de sécurité
        décline une demande, Anthropic peut la traiter avec un autre modèle Claude. Le contexte
        comprend toutes vos séances terminées, y compris les plus anciennes, toutes les séries
        terminées et les statistiques calculées depuis le carnet. Les noms, e-mails, pseudos,
        commentaires, photos et données d’amis sont exclus. Les exercices, dates, équipement, charges
        et répétitions peuvent être transmis. Votre texte peut lui-même contenir des données
        personnelles : évitez d’y saisir des informations que vous ne souhaitez pas transmettre.
        L’assistant ne reçoit aucun accès à la base et ses réponses restent en mémoire dans
        l’application ; elles ne sont ni sauvegardées dans votre compte ni ajoutées automatiquement
        au carnet. Les demandes supérieures à 2 000 000 octets sont refusées sans troncature
        silencieuse. Des compteurs techniques de quota (identifiant de compte et nombres de
        demandes, sans texte) sont supprimés avec le compte. À chaque nouvelle demande, les compteurs
        de plus de sept jours sont effacés.
      </p>
      <p>
        Anthropic conserve ces demandes et réponses un certain temps. Selon sa{" "}
        <a href="https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data">
          politique de conservation pour les produits commerciaux
        </a>
        , consultée le 2 décembre 2026, elles sont supprimées automatiquement de ses systèmes dans les
        30 jours. Elles peuvent être gardées plus longtemps lorsque la loi l’exige ou pour faire
        respecter sa politique d’utilisation : un contenu signalé par ses contrôles de sécurité peut
        être conservé jusqu’à 2 ans, et les scores de classification associés jusqu’à 7 ans. Anthropic{" "}
        <a href="https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training">
          indique ne pas utiliser par défaut
        </a>{" "}
        les données de ses produits commerciaux pour entraîner ses modèles. AntaVerse ne dispose pas d’un accord de rétention
        nulle et ne garantit donc pas l’absence de conservation.
      </p>
      <h2 id="stockage-local">3. Stockage local</h2>
      <ul>
        <li>
          localStorage : parties des jeux concernés, carnet Sport, session de connexion et copies du
          carnet par compte.
        </li>
        <li>
          IndexedDB : partie Quoi de 9, avec repli local si nécessaire, et photos des séances Sport.
        </li>
        <li>sessionStorage : noms d’équipes Sans le dire pendant la session.</li>
        <li>
          Cache du service worker : fichiers de l’application pour le fonctionnement hors ligne.
        </li>
      </ul>
      <p>
        Effacer les données locales ne supprime pas le compte Sport ni sa sauvegarde en ligne,
        récupérable après reconnexion.
      </p>
      <ClearLocalDataButton />
      <p>
        Vous pouvez aussi effacer les données du site depuis les réglages du navigateur. Pour
        supprimer le compte et ses données en ligne, utilisez{" "}
        <a href="/sport/compte/">Mon compte Sport</a>.
      </p>
      <h2>4. Finalités</h2>
      <p>
        Ces données permettent de jouer, reprendre une partie ou une séance, conserver le carnet et
        fonctionner hors ligne. Le compte Sport permet la sauvegarde et la récupération sur un autre
        appareil. Les amitiés servent au partage de séances demandé par les utilisateurs.
      </p>
      <h2>5. Notifications</h2>
      <p>
        Les notifications sont facultatives et nécessitent l’autorisation du navigateur sur chaque
        appareil. Elles indiquent le pseudo d’un ami et la fin d’une séance, sans détail des
        exercices. Un abonnement push technique est enregistré pour l’appareil. Vous pouvez le
        désactiver dans Social ou dans les réglages du navigateur. La déconnexion retire
        l’abonnement de cet appareil lorsqu’il est accessible.
      </p>
      <h2>6. Destinataires</h2>
      <p>
        {legalConfig.hostName} héberge le site et peut traiter les journaux techniques nécessaires à
        sa distribution. Supabase fournit les comptes, la base Sport et la fonction de l’assistant.
        Anthropic traite les demandes de l’assistant avec ses modèles Claude. Google ou Apple
        interviennent si vous choisissez leur connexion. Les services push du navigateur acheminent
        les notifications autorisées. Vos amis acceptés reçoivent les informations décrites
        ci-dessus.
      </p>
      <h2>7. Hébergement et transferts</h2>
      <p>
        La région de la base Sport est choisie à la création du projet Supabase. L’hébergement web,
        les connexions sociales, les push et le traitement assistant par Anthropic peuvent utiliser
        des infrastructures internationales. Pour l’assistant, le modèle peut être exécuté dans
        différentes régions du monde et Anthropic{" "}
        <a href="https://platform.claude.com/docs/en/manage-claude/data-residency">
          indique stocker les données de son API aux États-Unis
        </a>
        . Aucune résidence dans l’Union européenne n’est garantie. L’éditeur doit renseigner la région retenue
        et vérifier les garanties contractuelles des prestataires avant activation du service en
        production.
      </p>
      <h2>8. Conservation</h2>
      <p>
        Les données locales restent jusqu’à effacement. Le compte Sport et ses données en ligne
        restent jusqu’à suppression du compte. Les dix versions précédentes du carnet permettent une
        restauration. Les tâches push sont purgées après sept jours par le service d’envoi ; les
        identifiants des séances déjà annoncées restent pour éviter les doublons. Les compteurs de
        quota de l’assistant ne contiennent pas de texte : ceux de plus de sept jours sont purgés
        lors de la demande suivante, et les compteurs personnels sont supprimés avec le compte. Les
        demandes et réponses de l’assistant ne sont pas conservées dans le carnet ; chez Anthropic,
        elles suivent les durées indiquées à la section 2. Les journaux d’infrastructure suivent les
        politiques des prestataires.
      </p>
      <h2>9. Vos droits et contrôles</h2>
      <p>
        Mon compte Sport permet d’exporter le carnet, modifier le pseudo et supprimer le compte, ses
        sauvegardes, amitiés et abonnements. L’historique permet de corriger ou supprimer une séance
        ; ces changements sont transmis lors de la synchronisation.
      </p>
      <p>
        Contactez l’éditeur pour les demandes d’accès, rectification, effacement, limitation,
        opposition et portabilité prévues par la réglementation applicable. Les données des jeux
        d’ambiance restées sur votre appareil ne sont pas détenues par l’éditeur.
      </p>
      <h2>10. Réclamation</h2>
      <p>
        Vous pouvez saisir l’autorité de contrôle compétente, notamment la{" "}
        <a href="https://www.cnil.fr">CNIL</a>
        si l’éditeur relève de la France.
      </p>
      <h2>11. Public</h2>
      <p>
        Les jeux d’ambiance s’adressent aux adultes et jeunes adultes ; certains font référence à
        l’alcool. Le compte Sport est distinct de ces jeux. AntaVerse ne collecte pas
        intentionnellement de données auprès de jeunes enfants.
      </p>
      <h2>12. Sécurité</h2>
      <p>
        Le site utilise HTTPS. Les secrets serveur restent hors du navigateur. Les règles de base
        isolent les comptes et contrôlent les amitiés avant de partager les séances. Aucune mesure
        ne garantit une protection absolue.
      </p>
      <h2>13. Traceurs</h2>
      <p>
        Le stockage sert au fonctionnement, à la connexion et à la reprise du carnet, sans mesure
        d’audience ni publicité. Les connexions Google et Apple suivent aussi les politiques de ces
        fournisseurs.
      </p>
      <h2 id="evolution">14. Évolution</h2>
      <p>
        Cette politique doit être complétée avec les informations de l’éditeur et des prestataires
        réellement configurés avant activation du service en ligne.
      </p>
    </LegalPageShell>
  );
}
