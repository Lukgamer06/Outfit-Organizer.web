# Requirements Document

## Introduction

Digital Wardrobe PWA is a Progressive Web Application built with React, Vite, and TypeScript. It allows users to build a virtual closet by photographing their clothing and accessories, visualize outfit combinations through Outfit Boards generated from item photographs, plan outfits on a calendar, and receive outfit suggestions generated from manual preferences, usage patterns learned over time, and real-time weather data from an external meteorological API. All user data is synchronized to the cloud under a personal account.

## Glossary

- **App**: The Digital Wardrobe PWA, the Progressive Web Application described in this document.
- **User**: An authenticated person with a registered account who interacts with the App.
- **Item**: A wardrobe element belonging to one of the categories:
Top, Bottom, Dress, Footwear, Accessory, or Outerwear.
- **Wardrobe**: The User's collection of all stored Items.
- **Outfit**: A named combination of one or more Items selected from the Wardrobe.
- **Outfit Board**: A visual composition generated from the photographs of the Items that belong to an Outfit.
- **Calendar**: An in-app monthly/weekly view that maps Outfits to specific calendar dates.
- **Outfit Generator**: The in-app component that produces Outfit suggestions using the User's preferences, usage history, and weather data.
- **Preference Profile**: The User's explicitly configured preferred colors and Style Tags.
- **Weather API**: An external meteorological web service that returns current and forecast weather data for a given location.
- **Sync Service**: The cloud backend responsible for persisting and synchronizing User data across devices.
- **Favorite**: An Outfit explicitly marked by the User as a favorite.

---

## Requirements

### Requirement 1: User Registration and Authentication

**User Story:** As a new user, I want to register with a personal account, so that my wardrobe data is associated with me and kept private.

#### Acceptance Criteria

1. THE App SHALL provide a registration flow that accepts an email address and a password of at least 8 characters.
2. WHEN a User submits valid registration credentials, THE App SHALL create a unique account and issue an authenticated session within 5 seconds.
3. IF a registration email address is already associated with an existing account, THEN THE App SHALL display an error message stating that the email is already in use.
4. WHEN a User submits valid login credentials, THE App SHALL restore the authenticated session and load the User's Wardrobe data within 5 seconds.
5. IF login credentials are invalid, THEN THE App SHALL display an error message, not grant access to any User data, and not load any locally cached Wardrobe data.
6. WHEN an authenticated session expires, THE App SHALL redirect the User to the login screen, clear any locally cached User data from the active view, and not expose any User data under a partial or invalid session state before allowing access to protected features.
7. THE App SHALL support password reset by sending a reset link to the registered email address.

---

### Requirement 2: Cloud Data Synchronization

**User Story:** As a user with multiple devices, I want my wardrobe data synchronized to the cloud, so that my Wardrobe and Outfits are consistent across all my devices.

#### Acceptance Criteria

1. WHEN the User adds, edits, or deletes an Item, THE Sync Service SHALL persist the change to the cloud within 10 seconds while an internet connection is available.
2. WHEN the User opens the App on a new device after authenticating, THE App SHALL download and display the User's complete Wardrobe data before allowing editing.
3. WHILE the device has no internet connection, THE App SHALL allow the User to browse the existing Wardrobe and Outfits using locally cached data.
4. WHEN internet connectivity is restored after an offline period, THE Sync Service SHALL upload all pending local changes without data loss.
5. IF multiple updates occur for the same Item, THE Sync Service SHALL retain the most recently updated version.

---

### Requirement 3: Item Management

**User Story:** As a user, I want to photograph and catalog my clothing and accessories, so that I can build a complete digital Wardrobe.

#### Acceptance Criteria

1. WHEN the User initiates adding a new Item, THE App SHALL offer the choice to capture a photo using the device camera or to upload an image from the device gallery.

2. THE App SHALL support the following Item categories:
   - Top
   - Bottom
   - Dress
   - Footwear
   - Accessory
   - Outerwear

3. WHEN an image is captured or uploaded, THE App SHALL display the image and prompt the User to provide or confirm the following metadata before saving:
   - Category
   - Primary Color
   - Optional Name
   - One or more Style Tags
   - Minimum Temperature (°C)
   - Maximum Temperature (°C)
   - Rain Suitability
   - Weather Weight

4. THE App SHALL allow the User to assign one or more Style Tags from the fixed set:
   - Casual
   - Formal
   - Sport
   - Streetwear
   - Business
   - Party

5. THE App SHALL allow the User to assign a Weather Weight from the fixed set:
   - Light
   - Medium
   - Heavy

6. WHEN the User saves a new Item, THE App SHALL store the image and all associated metadata and display the Item in the Wardrobe view within 3 seconds.

7. WHEN the User selects an existing Item, THE App SHALL allow editing of all Item metadata, including:
   - Category
   - Primary Color
   - Name
   - Style Tags
   - Minimum Temperature
   - Maximum Temperature
   - Rain Suitability
   - Weather Weight
   - Image

8. WHEN the User deletes an Item, THE App SHALL remove it from the Wardrobe and from any Outfit that references the Item, and SHALL persist the change via the Sync Service.

9. THE App SHALL display all Wardrobe Items in a filterable grid view supporting filtering by:
   - Category
   - Color
   - Style Tag
   - Weather Weight

10. THE App SHALL allow the User to sort Wardrobe Items by creation date, last modification date, or category.
---

### Requirement 4: Outfit Board Visualization

**User Story:** As a user, I want to see a visual composition of the items in an outfit so that I can evaluate how the outfit looks before wearing it.

#### Acceptance Criteria

1. WHEN the User selects a combination of Items, THE App SHALL render an Outfit Board displaying the selected Item photographs together in a visual composition.
2. THE App SHALL render the Outfit Board within 3 seconds.
3. THE App SHALL arrange the Item photographs in a way that preserves visibility of all selected Items.
4. THE App SHALL generate a compact Outfit Board thumbnail suitable for display in Outfit lists and Calendar views.
5. WHEN an Outfit is modified by adding, removing, or replacing Items, THE Outfit Board SHALL automatically update to reflect the new Item composition without requiring the User to reload the view.

---

### Requirement 5: Outfit Creation and Management

**User Story:** As a user, I want to create and name outfit combinations, so that I can save and reuse my favorite looks.

#### Acceptance Criteria

1. WHEN the User creates a new Outfit, THE App SHALL allow selection of one or more Items from the Wardrobe.
2. WHEN the User saves an Outfit, THE App SHALL require a name of at least 1 character and store the Outfit linked to the User's account.
3. THE App SHALL display all saved Outfits in a list or grid view with their Outfit Board thumbnail.
4. WHEN the User marks an Outfit as a Favorite, THE App SHALL record it as a Favorite and use this signal in the Outfit Generator.
5. WHEN the User deletes an Outfit, THE App SHALL atomically remove the Outfit, its associated OutfitItem records, and all Calendar assignments referencing that Outfit within a single local Dexie transaction.
IF the device is offline or a remote synchronization attempt fails, THE deletion SHALL be marked as pending and retained for automatic retry by the Sync Service when connectivity is restored.
THE App SHALL NOT leave a partial local state in which the Outfit is deleted while any associated OutfitItems or Calendar assignments remain.
6. THE App SHALL allow the User to edit an existing Outfit by adding, removing, or replacing its Items.

---

### Requirement 6: Calendar with Daily Outfits

**User Story:** As a user, I want a calendar that shows which outfit I wore or plan to wear on each day, so that I can track and plan my looks over time.

#### Acceptance Criteria

1. THE App SHALL provide a Calendar view displaying at least a monthly grid of dates.
2. WHEN the User selects a calendar date, THE App SHALL allow the User to assign one Outfit to that date.
3. WHEN an Outfit is assigned to a date, THE App SHALL display the Outfit Board thumbnail on the calendar cell for that date.
4. THE App SHALL allow the User to remove or replace an Outfit assignment from any calendar date, and WHEN the assignment is removed or replaced, THE App SHALL permanently delete the previous assignment record for that date without retaining any historical record of it.
5. WHEN the User navigates to the current date in the Calendar, THE App SHALL highlight today's date and show the assigned Outfit if one exists.
6. THE App SHALL allow the User to view the Calendar in both monthly and weekly modes.

---

### Requirement 7: Outfit Generator with Manual Preferences

**User Story:** As a user, I want to configure my style preferences so that the outfit generator proposes combinations that match my taste.

#### Acceptance Criteria

1. THE App SHALL provide a Preference Profile screen where the User can select preferred colors and Style Tags from the fixed set {Casual, Formal, Sport, Streetwear, Business, Party}.
2. WHEN the User requests an outfit suggestion with a Preference Profile configured, THE Outfit Generator SHALL return at least one Outfit suggestion that satisfies all active color and Style Tag preference filters within 5 seconds.
3. WHEN the User accepts a suggested Outfit, THE App SHALL require the User to perform at least one of the following actions before the acceptance is confirmed: save the Outfit as a named Outfit, or assign the Outfit to a calendar date. THE App SHALL not allow the User to accept a suggestion without completing at least one of these two actions.
4. WHEN the User rejects a suggested Outfit, THE App SHALL offer a new suggestion without repeating the previously rejected combination in the same session.
5. IF no Wardrobe items match the active preference filters, THEN THE Outfit Generator SHALL inform the User that no matching items exist and suggest broadening the filters.

---

### Requirement 8: Outfit Recommendation Scoring System

**User Story:** As a user, I want outfit suggestions to prioritize combinations aligned with my preferences and past behavior.

#### Acceptance Criteria

1. THE App SHALL calculate an Outfit score using:
- Favorite status
- Color preference matches
- Style Tag matches
- Recent usage history
2. Favorite Outfits SHALL receive a score bonus of +20.
3. Each Style Tag match SHALL receive a score bonus of +15.
4. Each preferred color match SHALL receive a score bonus of +10.
5. An Outfit containing an Item worn on the previous day SHALL receive a -5 penalty.
6. THE App SHALL sort results by descending total score.
7. IF two Outfits receive the same score, THE App SHALL prioritize the most recently saved Outfit.

---

### Requirement 9: Weather-Aware Outfit Suggestions

**User Story:** As a user, I want outfit suggestions to account for the current weather, so that I always dress appropriately for the conditions outside.

#### Acceptance Criteria

1. WHEN the User requests an outfit suggestion, THE App SHALL request the User's current location permission if not already granted.

2. WHEN location permission is granted, THE App SHALL query the Weather API for the current minimum temperature, maximum temperature, and precipitation status at the User's location before generating a suggestion.

3. WHEN weather data is received, THE Outfit Generator SHALL exclude any Item whose configured minimum temperature is higher than the reported maximum temperature.

4. WHEN weather data is received, THE Outfit Generator SHALL exclude any Item whose configured maximum temperature is lower than the reported minimum temperature.

5. WHEN the reported precipitation status indicates rain, THE Outfit Generator SHALL exclude any Item whose rain suitability attribute is set to false.

6. EACH Item SHALL define a Weather Weight value from the fixed set {Light, Medium, Heavy} representing its suitability for different weather intensities.

7. WHEN the reported maximum temperature is greater than or equal to 28°C, THE Outfit Generator SHALL prioritize Items with a Weather Weight of Light and SHALL avoid selecting Heavy Items unless no alternative compatible Items exist.

8. WHEN the reported average temperature is between 18°C and 27°C, THE Outfit Generator SHALL prioritize Items with a Weather Weight of Medium.

9. WHEN the reported minimum temperature is lower than 18°C, THE Outfit Generator SHALL prioritize Items with a Weather Weight of Heavy.

10. WHEN the reported minimum temperature is lower than 18°C and the reported average temperature is between 18°C and 27°C, THE Outfit Generator SHALL apply the Heavy prioritization rule and SHALL NOT apply the Medium prioritization rule, because the minimum temperature represents the coldest and most restrictive condition.

11. THE Outfit Generator SHALL generate Outfit suggestions only from the remaining weather-compatible Items and SHALL rank weather-compatible combinations higher than incompatible combinations.

12. THE App SHALL display the location, reported minimum temperature, reported maximum temperature, and precipitation status used when generating the Outfit suggestion.

13. IF the Weather API request fails or does not return a response within 5 seconds, THEN THE Outfit Generator SHALL generate suggestions without weather filtering and SHALL notify the User that weather data was unavailable.

14. IF the User denies location permission, THEN THE Outfit Generator SHALL generate suggestions using only the User's Preference Profile and recommendation scoring data, without weather filtering, and SHALL notify the User that location access is required for weather-aware recommendations.

---

### Requirement 10: PWA Installation and Offline Support

**User Story:** As a user, I want to install the app on my device and use it offline, so that I can access my Wardrobe without an internet connection.

#### Acceptance Criteria

1. THE App SHALL meet PWA installability requirements including a valid Web App Manifest and a registered Service Worker, so that browsers offer an install prompt on supported platforms.
2. WHEN the App is installed on a device, THE App SHALL load and display the Wardrobe and saved Outfits from local cache without an internet connection.
3. THE App SHALL cache all Item images at the time they are saved, so that images remain available while the User is offline.
4. WHEN the App is launched offline, THE App SHALL display a status indicator informing the User that the device is offline and that sync is paused.
5. THE App SHALL update its Service Worker and cached assets in the background WHEN a new version is available and the User is online, without requiring manual reinstallation.

---

### Requirement 11: AI-Powered Autotagging

**User Story:** As a user, I want the App to automatically suggest metadata for an Item from its photo, so that I spend less time filling in category, color, style, and weather fields manually.

#### Acceptance Criteria

1. WHEN the User captures or uploads an item image, THE App SHALL present an optional "Autotag with AI" action that the User can activate before saving.
2. WHEN the User activates autotagging, THE App SHALL send the item image to the Autotagging Service and display a loading indicator while awaiting the response.
3. WHEN the Autotagging Service returns a response, THE App SHALL pre-populate the item form with:
- Category
- Primary Color
- Style Tags
- Minimum Temperature
- Maximum Temperature
- Rain Suitability
- Weather Weight
4. WHEN autotagging suggestions are displayed, THE App SHALL allow the User to accept, edit, or clear each suggested field individually before saving.
5. THE App SHALL allow the User to save the item using entirely manually entered values without activating autotagging.
6. IF the Autotagging Service does not return a response within 10 seconds, THEN THE App SHALL display all item fields empty and ready for manual entry, and SHALL notify the User that the autotagging service was unavailable.
7. IF the Autotagging Service returns a response after the 10-second timeout has already triggered the empty-fields fallback and unavailability notification, THEN THE App SHALL discard the late response and retain the current state of all fields exactly as the User left them, whether empty or manually edited.